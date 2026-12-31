export function hostName(value) {
  // Do not send a bearer token to an arbitrary URL, redirect, or local address.
  const host = value?.trim().toLowerCase();
  if (!host || !/^[a-z0-9][a-z0-9-]{0,61}[a-z0-9]\.vercel\.app$/.test(host))
    throw Error(
      "Pass your production hostname only, e.g. your-project.vercel.app",
    );
  return host;
}
