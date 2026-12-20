import { protocol as f, app as s, BrowserWindow as m, net as R, shell as _ } from "electron";
import * as r from "path";
import l from "path";
import { fileURLToPath as g, pathToFileURL as E } from "url";
const c = "app", w = "siges", v = `${c}://${w}/`;
function P(n, o) {
  let t;
  try {
    const p = new URL(n);
    if (p.host !== w) return null;
    t = decodeURIComponent(p.pathname);
  } catch {
    return null;
  }
  if (t.includes("\0")) return null;
  const i = r.resolve(o, `.${t}`), u = r.relative(o, i);
  return u.startsWith("..") || r.isAbsolute(u) ? null : r.extname(i) ? i : r.join(o, "index.html");
}
const b = g(import.meta.url), a = l.dirname(b);
let e = null;
const d = process.env.VITE_DEV_SERVER_URL;
f.registerSchemesAsPrivileged([
  { scheme: c, privileges: { standard: !0, secure: !0, supportFetchAPI: !0, corsEnabled: !0, stream: !0 } }
]);
function A() {
  const n = l.join(a, "../dist");
  f.handle(c, async (o) => {
    const t = P(o.url, n);
    if (!t) return new Response(null, { status: 404 });
    try {
      return await R.fetch(E(t).href);
    } catch {
      return new Response(null, { status: 404 });
    }
  });
}
function h() {
  e = new m({
    width: 1200,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    icon: l.join(a, "../public/siges_logo.png"),
    webPreferences: {
      preload: l.join(a, "preload.js"),
      nodeIntegration: !1,
      contextIsolation: !0,
      sandbox: !1,
      webSecurity: !0,
      allowRunningInsecureContent: !1
    },
    show: !1,
    titleBarStyle: "hiddenInset",
    frame: process.platform !== "darwin"
    // macOS uses hiddenInset titleBarStyle
  }), d ? (e.loadURL(d), e.webContents.openDevTools({ mode: "bottom" })) : e.loadURL(v), e.once("ready-to-show", () => {
    e == null || e.show();
  }), e.webContents.setWindowOpenHandler(({ url: n }) => (_.openExternal(n), { action: "deny" })), e.on("closed", () => {
    e = null;
  });
}
s.whenReady().then(() => {
  A(), h(), s.on("activate", () => {
    m.getAllWindows().length === 0 && h();
  });
});
s.on("window-all-closed", () => {
  process.platform !== "darwin" && s.quit();
});
