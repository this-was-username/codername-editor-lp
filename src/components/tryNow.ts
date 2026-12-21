const BASE_URL = '/app';
const SPLASH_TIMEOUT = 10_000;
const REVEAL_MS = 1100;

let launching = false;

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

async function iframeBootstrap(cfg: any) {
    // @ts-ignore
    const done = window.__mountDone;
    try {
        const base = cfg.origin + cfg.baseUrl;
        globalThis._VSCODE_FILE_ROOT = new URL(cfg.baseUrl + '/out/', cfg.origin).toString();

        await import(base + '/out/nls.messages.js');
        const { create, URI } = await import(base + '/out/vs/workbench/workbench.web.main.internal.js');

        const container = document.getElementById('workbench') as HTMLDivElement;

        const initialWorkspace = cfg.folder
            ? { folderUri: URI.parse(cfg.folder) }
            : cfg.workspace
                ? { workspaceUri: URI.parse(cfg.workspace) }
                : undefined;

        const ready = new Promise<void>((resolve) => {
            const observer = new MutationObserver(() => {
                if (container.querySelector('.monaco-workbench')) {
                    observer.disconnect();
                    resolve();
                }
            });
            observer.observe(container, { childList: true, subtree: true });
            setTimeout(() => { observer.disconnect(); resolve(); }, cfg.splashTimeout);
        });

        type URI = any;
        type Workspace = {
            folderUri?: URI;
            workspaceUri?: URI;
        };

        type OpenOptions = {
            payload?: unknown;
            reuse?: boolean;
        };

        create(container, {
            productConfiguration: { embedderIdentifier: 'codername-editor' },
            workspaceProvider: {
                workspace: initialWorkspace,
                trusted: undefined,
                async open(workspace: Workspace | undefined, options: OpenOptions) {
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
                        window.top?.location.assign(targetUrl);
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

    const code = `(${iframeBootstrap.toString()})(${JSON.stringify(config)});`;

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

    const editor = document.createElement('iframe');
    editor.id = 'editor-root';
    editor.srcdoc = '<!doctype html><html><head></head><body></body></html>';
    editor.style.cssText =
        'position:fixed;inset:0;width:100%;height:100%;border:0;z-index:0;background:#000;';
    editor.setAttribute('allow', 'clipboard-read; clipboard-write; fullscreen');

    let firstLoad = true;
    const mounted = new Promise<void>((resolve, reject) => {
        editor.addEventListener('load', () => {
            const isFirstLoad = firstLoad;
            firstLoad = false;
            void mountVSCode(editor).then(() => {
                if (isFirstLoad) {
                    resolve();
                }
            }, err => {
                if (isFirstLoad) {
                    reject(err);
                } else {
                    console.error('Failed to restore editor after reload', err);
                }
            });
        });
    });

    document.body.appendChild(editor);

    const targetY = document.documentElement.scrollHeight - window.innerHeight;
    if (window.scrollY !== targetY) {
        window.scrollTo(0, targetY);
    }

    if (getComputedStyle(lp).position === 'static') lp.style.position = 'relative';
    lp.style.zIndex = '1';
    lp.style.pointerEvents = 'none';

    document.documentElement.style.overflow = 'hidden';
    document.body.style.overflow = 'hidden';

    try {
        await mounted;
    } catch (err) {
        console.error('Failed to launch editor', err);
        editor.remove();
        lp.style.pointerEvents = '';
        document.documentElement.style.overflow = '';
        return;
    }

    const lpRect = lp.getBoundingClientRect();
    const mx = cx - lpRect.left;
    const my = cy - lpRect.top;

    const setHole = (r: number) => {
        const v = `radial-gradient(circle at ${mx}px ${my}px, transparent ${r}px, #000 ${r + 1.5}px)`;
        lp.style.maskImage = v;
        lp.style.webkitMaskImage = v;
    };
    setHole(0);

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
    document.body.style.overflow = '';
    editor.contentWindow?.focus();
};
