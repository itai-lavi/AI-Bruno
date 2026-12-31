#pragma once
#include <ArduinoWebsockets.h>
#include <WiFi.h>
#include <Preferences.h>
#include "display_data.h"

struct __attribute__((packed)) Provision {
  uint32_t epoch;
  char ssid[33], password[64], token[65], reserved[16], end[4];
};
static Provision settings;
static volatile int wifiReason;
static bool paired, paused, inCall;
static const char *stateName="Boot";
static uint32_t retryWifi, lastWake;
static int16_t *reply;
static constexpr size_t capacity = 24000*45;
static unsigned calls, replies, sentBlocks;
static int lastResult;

static void statusBar(const char *name, uint16_t color) {
  stateName=name;
  auto &lcd=M5.Display;
  lcd.fillRect(0,180,135,60,TFT_BLACK);
  lcd.setTextSize(1);
  lcd.setTextColor(color,TFT_BLACK);
  lcd.setCursor(7,(inCall || paused) ? 187 : 196);
  lcd.print(name);
  lcd.setCursor(7,203);
  lcd.setTextColor(TFT_WHITE,TFT_BLACK);
  if (inCall) lcd.print("A: end");
  else if (paused) lcd.print("B: resume");
}
static void homeBar() {
  if (paused) statusBar("Paused",TFT_ORANGE);
  else if (!paired) statusBar("USB setup",TFT_ORANGE);
  else if (!WiFi.isConnected()) statusBar("Joining Wi-Fi",TFT_ORANGE);
  else statusBar(wakeLabel,TFT_CYAN);
}

static void loadSettings() {
  Preferences prefs;
  prefs.begin("bruno",false);
  paired=prefs.getBytesLength("config")==sizeof(settings) &&
      prefs.getBytes("config",&settings,sizeof(settings))==sizeof(settings);
  prefs.end();
  if (!paired) return;
  if (time(nullptr)<settings.epoch) {
    timeval tv={(time_t)settings.epoch,0};
    settimeofday(&tv,nullptr);
  }
  WiFi.onEvent([](WiFiEvent_t event,WiFiEventInfo_t info) {
    wifiReason=info.wifi_sta_disconnected.reason;
  },ARDUINO_EVENT_WIFI_STA_DISCONNECTED);
  WiFi.persistent(false);
  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  WiFi.begin(settings.ssid,settings.password);
  configTime(0,0,"time.apple.com","pool.ntp.org");
}

static void provision() {
  Provision p={};
  Serial.setTimeout(3000);
  Serial.println("SETUP READY");
  if (Serial.readBytes((char*)&p,sizeof(p))!=sizeof(p) ||
      memcmp(p.end,"DONE",4) || p.ssid[32] || p.password[63] || p.token[64]) return;
  Preferences prefs;
  prefs.begin("bruno",false);
  bool ok=prefs.putBytes("config",&p,sizeof(p))==sizeof(p);
  prefs.end();
  if (ok) {
    Serial.println("SAVED");
    delay(300);
    ESP.restart();
  }
}

static void soundOn() {
  // M5Unified defaults to a 1x multiplier on StickS3. Keep headroom
  // below full scale even on the loudest limited gateway samples.
  auto cfg=M5.Speaker.config();
  cfg.magnification=M5.Power.getVBUSVoltage()>4300 ? 4 : 2;
  M5.Speaker.config(cfg);
  M5.Speaker.begin();
  // M5Stack recommends below 75% on battery to avoid brownouts.
  volume=M5.Power.getVBUSVoltage()>4300 ? 255 : 191;
  M5.Speaker.setChannelVolume(0,255);
  M5.Speaker.setVolume(volume);
}

// Keep the detector's 16 kHz mic open while TLS and Realtime connect.
// The first turn uses the playback allocation until the gateway says pause.
// A producer publishes only completed 30 ms blocks; playback cannot start
// until the producer has stopped. No audio leaves the device before listen.
#include <atomic>
static std::atomic<unsigned> captured{0};
static std::atomic<bool> capturing{false};
static SemaphoreHandle_t captureDone;
static unsigned bufferedMs, firstReplyMs;
static void captureFirstTurn(void*) {
  unsigned count=0;
  while (capturing && count<capacity/480) {
    if (M5.Mic.isRecording()>1) { delay(1); continue; }
    memcpy(reply+count*480,pcm[slot],sizeof(pcm[slot]));
    captured=++count;
    if (!M5.Mic.record(pcm[slot],480,16000)) break;
    slot^=1;
  }
  xSemaphoreGive(captureDone);
  vTaskDelete(nullptr);
}
static void finishCapture() {
  if (!capturing.exchange(false)) return;
  xSemaphoreTake(captureDone,portMAX_DELAY);
  memset(reply,0,captured.load()*sizeof(pcm[0]));
}
static bool startCapture() {
  if (!captureDone) captureDone=xSemaphoreCreateBinary();
  if (!captureDone) return false;
  captured=0;
  capturing=true;
  if (xTaskCreate(captureFirstTurn,"voiceIn",4096,nullptr,3,nullptr)!=pdPASS) {
    capturing=false;
    return false;
  }
  return true;
}

// Convert each pair of samples to three for the 24 kHz gateway.
static void upsample(const int16_t *input,int16_t *output) {
  for (int i=0,j=0;i<480;i+=2,j+=3) {
    int a=input[i],b=input[i+1],c=input[i<478 ? i+2 : i+1];
    output[j]=a;
    output[j+1]=(a+2*b)/3;
    output[j+2]=(2*b+c)/3;
  }
}

static int conversation(bool probe) {
  if (!WiFi.isConnected()) return -1;
  if (!reply) reply=(int16_t*)ps_malloc(capacity*sizeof(int16_t));
  if (!reply) return -2;
  if (!probe) {
    if (!startCapture()) return -4;
    statusBar("Talk now",TFT_GREEN);
    bufferedMs=firstReplyMs=0;
  }
  using namespace websockets;
  WebsocketsClient ws;
  ws.setCACert(gatewayCert);
  ws.addHeader("Authorization", String("Bearer ")+settings.token);
  ws.addHeader("Origin","");
  enum Phase { Connecting, Recording, Waiting, Playing };
  Phase phase=Connecting;
  bool done=false, complete=false;
  uint32_t started=millis(),speakerAt=0,lastData=started;
  size_t received=0,queued=0;
  unsigned buf=0,readBlock=0;
  int result=-3;
  static int16_t voice[2][720];
  ws.onMessage([&](WebsocketsMessage m) {
    lastData=millis();
    if (m.isBinary()) {
      if (phase!=Waiting && phase!=Playing) return;
      if ((m.length()&1) || received+m.length()/2>capacity) { done=true; return; }
      memcpy(reply+received,m.c_str(),m.length());
      received+=m.length()/2;
      phase=Playing;
      return;
    }
    auto msg=m.data();
    if (msg=="ready") {
      if (probe) { result=1; done=true; return; }
      ws.send("wake");
      ++calls;
    } else if (msg=="listen") {
      buf=0;
      if (capturing) bufferedMs=captured.load()*30;
      else if (!M5.Mic.begin() || !M5.Mic.record(voice[0],720,24000) ||
          !M5.Mic.record(voice[1],720,24000)) { result=-4; done=true; return; }
      statusBar("Talk now",TFT_GREEN);
      phase=Recording;
      result=2;
    } else if (msg=="pause" && phase==Recording) {
      finishCapture();
      M5.Mic.end();
      statusBar("Thinking...",TFT_YELLOW);
      phase=Waiting;
      received=queued=0;
      complete=false;
      soundOn();
      speakerAt=millis();
    } else if (msg=="search" && phase==Waiting) {
      statusBar("Searching...",TFT_CYAN);
    } else if (msg=="end") {
      complete=true;
      phase=Playing;
    } else if (msg=="error") { result=-5; done=true; }
  });
  if (!ws.connectSecure(gatewayHost,443,"/api/collar")) {
    finishCapture();
    return -6;
  }
  while (!done && ws.available() && millis()-started<185000) {
    M5.update();
    if (M5.BtnA.wasPressed() || M5.BtnB.wasPressed()) break;
    ws.poll();
    if (done) break;
    if (phase==Recording && capturing) {
      if (readBlock<captured.load()) {
        upsample(reply+readBlock++*480,voice[0]);
        if (!ws.sendBinary((const char*)voice[0],sizeof(voice[0]))) break;
        ++sentBlocks;
      }
    } else if (phase==Recording && M5.Mic.isRecording()<2) {
      if (!ws.sendBinary((const char*)voice[buf],sizeof(voice[buf]))) break;
      ++sentBlocks;
      if (!M5.Mic.record(voice[buf],720,24000)) break;
      buf^=1;
    }
    if (phase==Playing && millis()-speakerAt>=1000) {
      size_t n=received-queued;
      if ((n>=4800 || (complete && n)) && M5.Speaker.isPlaying(0)<2) {
        if (!queued) { firstReplyMs=millis()-speakerAt; statusBar(replyLabel,TFT_CYAN); }
        if (n>4800) n=4800;
        if (M5.Speaker.playRaw(reply+queued,n,24000,false,1,0)) queued+=n;
      }
      if (complete && queued==received && !M5.Speaker.isPlaying()) {
        delay(130);
        M5.Speaker.end();
        if (received) ++replies;
        phase=Connecting;
        complete=false;
        ws.send("played");
      }
    }
    if (millis()-lastData>50000) break;
    delay(1);
  }
  finishCapture();
  ws.close();
  M5.Mic.end();
  M5.Speaker.end();
  return result;
}
