const BASE_URL = '/app';
const SPLASH_TIMEOUT = 10_000;
const REVEAL_MS = 1100;

let launching = false;

const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const easeInOutCubic = (t: number) =>
    t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

function iframeReady(iframe: HTMLIFrameElement): Promise<void> {
    return new Promise((resolve) => {
        const done = () => resolve();
        const doc = iframe.contentDocument;
        if (doc && doc.readyState === 'complete' && doc.body) return done();
        iframe.addEventListener('load', done, { once: true });
    });
}

async function mountVSCode(iframe: HTMLIFrameElement) {
    await iframeReady(iframe);

    const win = iframe.contentWindow as any;
    const doc = iframe.contentDocument!;
    const origin = window.location.origin;

    const currentUrl = new URL(window.location.href);
    const config = {
        origin,
        baseUrl: BASE_URL,
        folder: currentUrl.searchParams.get('folder'),
        workspace: currentUrl.searchParams.get('workspace'),
        splashTimeout: SPLASH_TIMEOUT,
    };

    const style = doc.createElement('style');
    style.textContent = `
    html, body, #workbench {
        margin: 0;
        padding: 0;
        width: 100%;
        height: 100%;
        overflow: hidden;
    }
`;

    const css = `${origin}${BASE_URL}/out/vs/workbench/workbench.web.main.internal.css`;
    const link = doc.createElement('link');
    link.rel = 'stylesheet';
    link.href = css;

    const workbench = doc.createElement('div');
    workbench.id = 'workbench';

    doc.head.append(link, style);
    doc.body.replaceChildren(workbench);

    const finished = new Promise<void>((resolve, reject) => {
        win.__mountDone = { resolve, reject };
    });

    const code = `
        const cfg = ${JSON.stringify(config)};
        const done = window.__mountDone;
        try {
            const base = cfg.origin + cfg.baseUrl;
            globalThis._VSCODE_FILE_ROOT = new URL(cfg.baseUrl + '/out/', cfg.origin).toString();

            await import(base + '/out/nls.messages.js');
            const { create, URI } = await import(base + '/out/vs/workbench/workbench.web.main.internal.js');

            const container = document.getElementById('workbench');

            const initialWorkspace = cfg.folder
                ? { folderUri: URI.parse(cfg.folder) }
                : cfg.workspace
                    ? { workspaceUri: URI.parse(cfg.workspace) }
                    : undefined;

            const ready = new Promise((resolve) => {
                const observer = new MutationObserver(() => {
                    if (container.querySelector('.monaco-workbench')) {
                        observer.disconnect();
                        resolve();
                    }
                });
                observer.observe(container, { childList: true, subtree: true });
                setTimeout(() => { observer.disconnect(); resolve(); }, cfg.splashTimeout);
            });

            create(container, {
                productConfiguration: { embedderIdentifier: 'codername-editor' },
                workspaceProvider: {
                    workspace: initialWorkspace,
                    trusted: undefined,
                    async open(workspace, options) {
                        const targetUrl = new URL(cfg.baseUrl + '/', cfg.origin);
                        if (workspace && workspace.folderUri) {
                            targetUrl.searchParams.set('folder', URI.revive(workspace.folderUri).toString(true));
                        } else if (workspace && workspace.workspaceUri) {
                            targetUrl.searchParams.set('workspace', URI.revive(workspace.workspaceUri).toString(true));
                        } else {
                            targetUrl.searchParams.set('ew', 'true');
                        }
                        if (options && options.payload) {
                            targetUrl.searchParams.set('payload', JSON.stringify(options.payload));
                        }
                        if (options && options.reuse) {
                            // navigate the top page, not the about:blank iframe
                            window.top.location.assign(targetUrl);
                            return true;
                        }
                        return !!window.open(targetUrl, '_blank');
                    },
                },
            });

            await ready;
            done.resolve();
        } catch (e) {
            done.reject(e);
        }
    `;

    const script = doc.createElement('script');
    script.type = 'module';
    script.textContent = code;
    doc.head.appendChild(script);

    await finished;
}

export const tryNow = async (tryItNowButton: HTMLButtonElement) => {
    if (launching) return;

    const lp = document.getElementById('lp-root');
    if (!lp) return;
    launching = true;

    const btn = tryItNowButton.getBoundingClientRect();
    const cx = btn.left + btn.width / 2;
    const cy = btn.top + btn.height / 2;

    const maxR =
        Math.hypot(
            Math.max(cx, window.innerWidth - cx),
            Math.max(cy, window.innerHeight - cy),
        ) + 4;

    const overlay = document.createElement('div');
    overlay.style.cssText =
        'position:fixed;inset:0;background:#000;z-index:9999;opacity:0;transition:opacity .35s ease;';
    document.body.appendChild(overlay);
    document.documentElement.style.overflow = 'hidden';
    await nextFrame();
    overlay.style.opacity = '1';

    const editor = document.createElement('iframe');
    editor.id = 'editor-root';
    editor.src = 'about:blank';
    editor.style.cssText =
        'position:fixed;inset:0;width:100%;height:100%;border:0;z-index:0;background:#000;';
    editor.setAttribute('allow', 'clipboard-read; clipboard-write; fullscreen');
    document.body.appendChild(editor);

    if (getComputedStyle(lp).position === 'static') lp.style.position = 'relative';
    lp.style.zIndex = '1';
    lp.style.pointerEvents = 'none';

    try {
        await mountVSCode(editor);
    } catch (err) {
        console.error('Failed to launch editor', err);
        editor.remove();
        lp.style.pointerEvents = '';
        document.documentElement.style.overflow = '';
        overlay.style.opacity = '0';
        await sleep(350);
        overlay.remove();
        launching = false;
        return;
    }

    // Create the hole (r = 0) in the lp, then lift the overlay
    const lpRect = lp.getBoundingClientRect();
    const mx = cx - lpRect.left;
    const my = cy - lpRect.top;

    const setHole = (r: number) => {
        const v = `radial-gradient(circle at ${mx}px ${my}px, transparent ${r}px, #000 ${r + 1.5}px)`;
        lp.style.maskImage = v;
        lp.style.webkitMaskImage = v;
    };
    setHole(0);

    overlay.style.transition = 'opacity .3s ease';
    overlay.style.opacity = '0';
    await sleep(300);
    overlay.remove();

    const start = performance.now();
    await new Promise<void>((resolve) => {
        const tick = (now: number) => {
            const t = Math.min((now - start) / REVEAL_MS, 1);
            setHole(easeInOutCubic(t) * maxR);
            t < 1 ? requestAnimationFrame(tick) : resolve();
        };
        requestAnimationFrame(tick);
    });

    lp.style.display = 'none';
    document.documentElement.style.overflow = '';
    editor.contentWindow?.focus();
};