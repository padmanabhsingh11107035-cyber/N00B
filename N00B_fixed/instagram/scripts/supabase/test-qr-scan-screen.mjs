// The full-screen QR scanner and the NOOB Draw pointer line (2026-12-02).
import fs from 'node:fs';
let passed = 0, failed = 0;
const check = (c, l) => { if (c) { passed++; console.log('  ok   ' + l); } else { failed++; console.log('  FAIL ' + l); } };
const read = (p) => fs.readFileSync(p, 'utf8').split('\r').join('');
const sc = read('src/components/Common/QrScanScreen.tsx'), css = read('src/components/Common/qrScanScreen.css');
check(sc.includes("title = 'Scan any QR code'") && css.includes('.qs-root { position: fixed; inset: 0;') && css.includes('.qs-title'), 'full screen, with the big "Scan any QR code" title');
check(['qr-my', 'qr-gallery', 'qr-torch', 'qr-zoom'].every((t) => sc.includes(`data-testid="${t}"`)) && sc.includes('>My QR<') && sc.includes('>Gallery<') && sc.includes('>Torch<') && sc.includes('>Zoom<'), 'the four tools under the picture: My QR, Gallery, Torch, Zoom');
check(sc.includes('torch: !torchOn') && sc.includes('caps.zoom') && sc.includes('readPicture') && sc.includes('jsQR(ctx.getImageData'), 'torch and zoom use the camera when it can; the gallery picture is read on the phone');
check(sc.includes('data-testid="qr-manual"') && sc.includes('Enter username or name') || read('src/components/Profile/QrScannerPage.tsx').includes('Enter username or name'), 'a pill to type a name');
const page = read('src/components/Profile/QrScannerPage.tsx'), modal = read('src/components/Common/QrScannerModal.tsx');
check(page.includes('<QrScanScreen') && modal.includes('<QrScanScreen') && page.includes('Profile finder using QR') && modal.includes('media-dark'), 'the Profile finder and the Send points scanner both use it');
const qrCss = read('src/components/Profile/profileQr.css'), pv = read('src/components/Profile/ProfileView.tsx');
check(pv.includes('onMyQr={() => { setShowQrScannerPage(false); setQrFromScanner(true); setShowProfileQrModal(true); }}'), 'My QR opens the person\'s own code');
check(pv.includes('if (qrFromScanner) { setQrFromScanner(false); setShowQrScannerPage(true); }'), 'My QR opened from the scanner: Back returns to the scanner, not to the page under it');
check(qrCss.includes('.qr-body { justify-content: flex-start;') && qrCss.includes('.qr-card { margin-top: auto; }') && qrCss.includes('calc(100dvh - 560px)'), 'My QR page: nothing is cut at the top or bottom (centred with auto margins, the code shrinks on a short screen)');
check(/\.dr-reel-line \{ position: absolute; z-index: 2;/.test(read('src/components/Draw/draw.css')) && /\.dr-reel-strip \{ display: flex; position: relative; z-index: 1;/.test(read('src/components/Draw/draw.css')), 'NOOB Draw: the green pointer line is in front of the prize boxes');
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
