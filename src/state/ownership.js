// The channel only carries hand-off requests. Web Locks still decides which
// one of several waiting tabs can write. A denied hand-off keeps the old
// tab live, including its unsaved manuscript, selected picture or draft note.
import { uid } from "../util.js";

const NAME = "folio-atelier-library";

export function libraryLock({ onLost, mayRelease }) {
  let channel, manager, release, held;
  try { manager = navigator.locks; } catch (error) { /* storage denied */ }
  try { channel = manager && new BroadcastChannel(NAME); } catch (error) { /* retry after close */ }

  function acquire() {
    if (!manager) return Promise.resolve(true);
    return new Promise((resolve) => {
      held = manager.request(NAME, { ifAvailable: true }, (lock) => {
        resolve(Boolean(lock));
        if (lock) return new Promise((done) => { release = done; });
      }).catch((error) => {
        // An older instance may still request an unconditional takeover.
        if (release) {
          release = null;
          onLost();
        }
        if (error.name === "SecurityError") manager = null;
        resolve(!manager);
      });
    });
  }

  channel?.addEventListener("message", async ({ data }) => {
    if (!release || !data?.request) return;
    const ready = await mayRelease();
    if (!release) return;
    // If the requesting tab already timed out while we waited on slow storage,
    // keep ownership here instead of freezing both tabs.
    if (data.expires && Date.now() > data.expires) return;
    if (ready) {
      onLost();
      release();
      release = null;
      await held;
    }
    channel.postMessage({ reply: data.request });
  });

  async function request() {
    if (await acquire()) return true;
    if (!channel) return false;
    const request = uid("switch");
    const expires = Date.now() + 2200;
    await new Promise((resolve) => {
      const finish = () => {
        channel.removeEventListener("message", listen);
        clearTimeout(timer);
        resolve();
      };
      const listen = ({ data }) => { if (data?.reply === request) finish(); };
      const timer = setTimeout(finish, 2400);
      channel.addEventListener("message", listen);
      channel.postMessage({ request, expires });
    });
    return acquire();
  }

  return { acquire, request, get exclusive() { return Boolean(release); } };
}
