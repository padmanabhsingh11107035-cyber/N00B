// Tapping a person's PICTURE opens the picture page (ProfileCard); tapping their NAME opens the full profile. The many places that open a profile all call the same function and do not say which of the two was tapped,
// so the last tap is remembered here: it was "on a picture" when it landed on an image, a video or a canvas (a picture, or a live picture), and not on text.
let lastPictureTapAt = 0;
let installed = false;
export function installPictureTapWatcher(): void {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  window.addEventListener('pointerdown', (e) => {
    const t = e.target as Element | null;
    // the picture itself, OR a frame around a picture that has no words in it (a ring or an overlay can sit over the picture and take the tap instead of it)
    const onPic = !!t && typeof t.closest === 'function' && (!!t.closest('img, video, canvas') || (!(t.textContent || '').trim() && !!t.querySelector('img, video, canvas')));
    lastPictureTapAt = onPic ? Date.now() : 0;
  }, true);
}
/** true if the tap that is opening a profile just now landed on a picture */
export function tapWasOnPicture(): boolean { return lastPictureTapAt > 0 && Date.now() - lastPictureTapAt < 1500; }
