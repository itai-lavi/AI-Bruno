#include <M5Unified.h>
#include <Chirale_TensorFlowLite.h>
#include <tensorflow/lite/micro/micro_interpreter.h>
#include <tensorflow/lite/micro/micro_mutable_op_resolver.h>
#include <tensorflow/lite/micro/micro_resource_variable.h>
#include <tensorflow/lite/experimental/microfrontend/lib/frontend_util.h>
#include "model.h"

// StickS3 sensitivity is independent of the desktop model manifest.
constexpr float deviceCutoff = 0.35f;
static unsigned activeFrames;
static FrontendState front;
static tflite::MicroInterpreter *net;
static int16_t pcm[2][480];
static unsigned slot, slices, hits, frames, historyIndex;
static float history[5], peak, lastHit;
static int volume, micSpan, meterSpan;
static uint32_t lastAudio, lastMeter;
static unsigned restarts, flatFrames, liveBlocks;
static bool meterPulse;

#include "collar.h"

void updateMeter(const int16_t *samples) {
  int lo=32767, hi=-32768;
  for (int i=0;i<480;i++) {
    int v=samples[i];
    if (v<lo) lo=v;
    if (v>hi) hi=v;
  }
  int span=hi-lo;
  flatFrames = span==0 ? flatFrames+1 : 0;
  if (span>micSpan) micSpan=span;
  if (span>meterSpan) meterSpan=span;
  lastAudio=millis();
  if (lastAudio-lastMeter<100) return;
  lastMeter=lastAudio;
  auto &lcd=M5.Display;
  int width=constrain(int(14*log2f(1+meterSpan/128.f)),0,106);
  lcd.fillRect(7,221,width,7,TFT_CYAN);
  lcd.fillRect(7+width,221,106-width,7,TFT_DARKGREY);
  meterPulse=!meterPulse;
  lcd.fillCircle(124,224,4,meterPulse ? TFT_WHITE : TFT_BLUE);
  meterSpan=0;
}
static const char *failure;

void fail(const char *reason) {
  failure = reason;
  statusBar(reason,TFT_RED);
  for (;;) {
    Serial.printf("ERROR %s\n",failure);
    delay(1000);
  }
}

void initDetector() {
  FrontendConfig cfg;
  FrontendFillConfigWithDefaults(&cfg);
  cfg.window.size_ms = 30;
  cfg.window.step_size_ms = 10;
  cfg.filterbank.num_channels = 40;
  cfg.pcan_gain_control.enable_pcan = 1;
  if (!FrontendPopulateState(&cfg,&front,16000)) fail("Frontend failed");
  static tflite::MicroMutableOpResolver<13> ops;
  ops.AddVarHandle(); ops.AddReadVariable(); ops.AddAssignVariable();
  ops.AddCallOnce(); ops.AddConv2D(); ops.AddDepthwiseConv2D();
  ops.AddReshape(); ops.AddConcatenation(); ops.AddSplitV();
  ops.AddFullyConnected(); ops.AddQuantize(); ops.AddStridedSlice(); ops.AddLogistic();
  constexpr int bytes = 48000;
  auto arena = (uint8_t*)heap_caps_aligned_alloc(16,bytes,MALLOC_CAP_INTERNAL|MALLOC_CAP_8BIT);
  if (!arena) arena = (uint8_t*)ps_malloc(bytes);
  if (!arena) fail("Arena failed");
  auto allocator = tflite::MicroAllocator::Create(arena,bytes);
  auto vars = tflite::MicroResourceVariables::Create(allocator,32);
  static tflite::MicroInterpreter instance(tflite::GetModel(modelData),ops,allocator,vars);
  net = &instance;
  if (net->AllocateTensors()!=kTfLiteOk) fail("Tensor error");
  if (net->input(0)->bytes!=120 || net->input(0)->type!=kTfLiteInt8 ||
      net->output(0)->type!=kTfLiteUInt8) fail("Model mismatch");
}

void resetAudio() {
  FrontendReset(&front);
  if (net->Reset()!=kTfLiteOk) fail("Reset failed");
  memset(history,0,sizeof(history));
  activeFrames = slices = historyIndex = frames = slot = 0;
  peak = 0;
}

float processAudio(int16_t *audio) {
  float best = 0;
  // Reject empty PCM even if recurrent state produces a high score.
  if (activeFrames) --activeFrames;
  for (int i=0;i<480;i++) {
    if (audio[i]>64 || audio[i]<-64) { activeFrames=20; break; }
  }
  for (int k=0;k<480;k+=160) {
    size_t used = 0;
    auto row = FrontendProcessSamples(&front,audio+k,160,&used);
    if (used!=160) fail("Frame error");
    if (!row.size) continue;
    if (row.size!=40) fail("Feature error");
    auto in = net->input(0);
    for (int j=0;j<40;j++) {
      // Match pymicro_features scaling and the desktop int8 conversion.
      int q = int(row.values[j]*0.0390625f/in->params.scale+in->params.zero_point);
      in->data.int8[slices*40+j] = constrain(q,-128,127);
    }
    if (++slices < 3) continue;
    slices = 0;
    if (net->Invoke()!=kTfLiteOk) fail("Inference error");
    auto out = net->output(0);
    history[historyIndex++ % 5] = (out->data.uint8[0]-out->params.zero_point)*out->params.scale;
    float score = 0;
    for (float v: history) score += v/5;
    if (++frames>=5 && score>best) best = score;
  }
  if (best>peak) peak=best;
  return activeFrames ? best : 0;
}

void listen() {
  resetAudio();
  if (!M5.Mic.begin()) fail("Mic failed");
  lastAudio=millis();
  flatFrames=micSpan=meterSpan=0;
  homeBar();
  for (auto &buf: pcm)
    if (!M5.Mic.record(buf,480,16000)) fail("Capture error");
}

void setup() {
  Serial.begin(115200);
  Serial.setTxTimeoutMs(1);
  auto cfg = M5.config();
  cfg.internal_mic = true;
  cfg.internal_spk = true;
  M5.begin(cfg);
  M5.Power.setExtOutput(false);
  M5.Display.setRotation(0);
  M5.Display.setBrightness(85);
  M5.Speaker.end();
  M5.Display.fillScreen(TFT_BLACK);
#ifdef HAS_PORTRAIT
  M5.Display.drawJpg(brunoPortrait,sizeof(brunoPortrait),0,0);
#else
  M5.Display.setTextColor(TFT_CYAN,TFT_BLACK);
  M5.Display.setTextSize(4);
  M5.Display.setCursor(31,50);
  M5.Display.print("HEY");
  const int scale = 22 / strlen(petLabel);
  M5.Display.setTextSize(scale > 4 ? 4 : scale);
  M5.Display.setCursor((135 - M5.Display.textWidth(petLabel)) / 2,92);
  M5.Display.print(petLabel);
#endif
  statusBar("Starting...",TFT_CYAN);
  initDetector();
  loadSettings();
  lastWake=millis();
  if (paired) listen(); else homeBar();
}

void loop() {
  // An attached USB cable does not imply a reader. Never stream logs in the audio loop.
  const int command = Serial.available() ? Serial.read() : -1;
  M5.update();
  if (command=='P') { provision(); return; }
  if (command == 'S') {
    Serial.printf("LISTENING cloud=1 frames=%u peak=%.4f hits=%u last=%.3f vol=%d cutoff=%.2f micSpan=%d restarts=%u arena=%u liveBlocks=%u ms=%lu wifi=%d mode=%s result=%d calls=%u replies=%u sent=%u reason=%d heap=%u bufferedMs=%u playbackMs=%u\n",
      frames,peak,hits,lastHit,volume,deviceCutoff,micSpan,restarts,(unsigned)net->arena_used_bytes(),liveBlocks,(unsigned long)millis(),(int)WiFi.status(),stateName,lastResult,calls,replies,sentBlocks,wifiReason,ESP.getFreeHeap(),bufferedMs,firstReplyMs);
    peak=0;
    micSpan=0;
  }
  if (!paired) { delay(10); return; }
  if (M5.BtnB.wasPressed() || command=='B') {
    paused=!paused;
    if (paused) { M5.Mic.end(); homeBar(); } else listen();
    return;
  }
  static bool online=false;
  if (online!=WiFi.isConnected()) { online=WiFi.isConnected(); homeBar(); }
  if (paired && !online && millis()-retryWifi>20000) {
    retryWifi=millis();
    WiFi.reconnect();
  }
  if (command=='C') {
    M5.Mic.end();
    lastResult=conversation(true);
    if (!paused) listen();
    return;
  }
  if (paused) { delay(10); return; }
  if (millis()-lastAudio>1500 || flatFrames>=100) {
    ++restarts;
    M5.Mic.end();
    listen();
    return;
  }
  static bool request=false;
  request |= M5.BtnA.wasPressed() || command=='A';
  if (M5.Mic.isRecording()>1) { delay(1); return; }
  ++liveBlocks;
  updateMeter(pcm[slot]);
  float score=processAudio(pcm[slot]);
  if (request || (frames>15 && score>=deviceCutoff && millis()-lastWake>3500)) {
    if (!request) { ++hits; lastHit=score; }
    request=false;
    inCall=true;
    lastResult=conversation(false);
    if (lastResult<0) M5.Mic.end();
    inCall=false;
    if (lastResult<0) {
      statusBar(lastResult==-1 ? "No Wi-Fi" : lastResult==-6 ? "Check cloud" : "Call failed",TFT_ORANGE);
      delay(1500);
    }
    lastWake=millis();
    listen();
  } else {
    if (!M5.Mic.record(pcm[slot],480,16000)) fail("Mic queue error");
    slot^=1;
  }
}
