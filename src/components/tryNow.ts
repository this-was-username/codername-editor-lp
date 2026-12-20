const BASE_URL = '/app';
const SPLASH_TIMEOUT = 10_000;
const REVEAL_MS = 1100;

const tryItNowButton = document.querySelector<HTMLElement>('#try-it-now');
let launching = false;

const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const easeInOutCubic = (t: number) =>
    t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

async function mountVSCode(container: HTMLElement) {
    globalThis._VSCODE_FILE_ROOT = new URL(`${BASE_URL}/out/`, window.location.origin).toString();
    await import(/* @vite-ignore */ `${BASE_URL}/out/nls.messages.js`);
    const { create, URI } = await import(
      /* @vite-ignore */ `${BASE_URL}/out/vs/workbench/workbench.web.main.internal.js`
    );

    const currentUrl = new URL(window.location.href);
    const folder = currentUrl.searchParams.get('folder');
    const workspace = currentUrl.searchParams.get('workspace');
    const initialWorkspace = folder
        ? { folderUri: URI.parse(folder) }
        : workspace
            ? { workspaceUri: URI.parse(workspace) }
            : undefined;

    const ready = new Promise<void>((resolve) => {
        const observer = new MutationObserver(() => {
            if (container.querySelector('.monaco-workbench')) {
                observer.disconnect();
                resolve();
            }
        });
        observer.observe(container, { childList: true, subtree: true });
        setTimeout(() => {
            observer.disconnect();
            resolve();
        }, SPLASH_TIMEOUT);
    });

    create(container, {
        productConfiguration: { embedderIdentifier: 'codername-editor' },
        workspaceProvider: {
            workspace: initialWorkspace,
            trusted: undefined,
            async open(workspace: any, options: any) {
                const targetUrl = new URL(`${BASE_URL}/`, window.location.origin);
                if (workspace?.folderUri) {
                    targetUrl.searchParams.set('folder', URI.revive(workspace.folderUri).toString(true));
                } else if (workspace?.workspaceUri) {
                    targetUrl.searchParams.set('workspace', URI.revive(workspace.workspaceUri).toString(true));
                } else {
                    targetUrl.searchParams.set('ew', 'true');
                }
                if (options?.payload) {
                    targetUrl.searchParams.set('payload', JSON.stringify(options.payload));
                }
                if (options?.reuse) {
                    window.location.assign(targetUrl);
                    return true;
                }
                return !!window.open(targetUrl, '_blank');
            },
        },
    });

    await ready;
}

export const tryNow = async (tryItNowButton: HTMLButtonElement) => {
    if (launching) return;
    launching = true;

    const lp = document.getElementById('lp-root');
    if (!lp) return;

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
    await sleep(380);

    const editor = document.createElement('div');
    editor.id = 'editor-root';
    editor.style.cssText = 'position:fixed;inset:0;z-index:0;';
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

    // 3. Create the hole (r = 0) in the lp, then lift the overlay
    const lpRect = lp.getBoundingClientRect();
    const mx = cx - lpRect.left; // mask coords are relative to lp-root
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
};