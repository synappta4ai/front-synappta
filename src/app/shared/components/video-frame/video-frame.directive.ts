import { Directive, ElementRef, inject } from '@angular/core';

/**
 * Pinta un fotograma en los `<video>` usados como preview: con solo
 * `preload="metadata"` el elemento queda negro hasta que se reproduce, así que
 * al cargar los metadatos saltamos un instante y el navegador dibuja ese frame.
 */
@Directive({
  selector: 'video[appVideoFrame]',
  host: {
    preload: 'metadata',
    muted: '',
    playsinline: '',
    '(loadedmetadata)': 'onMetadata()',
  },
})
export class VideoFrameDirective {
  private readonly host = inject<ElementRef<HTMLVideoElement>>(ElementRef);

  protected onMetadata(): void {
    const video = this.host.nativeElement;
    const duration = video.duration;
    if (!Number.isFinite(duration) || duration <= 0) {
      return;
    }
    // Un pelo dentro del primer segundo: el frame inicial suele estar en negro.
    const target = Math.min(0.25, duration / 3);
    if (video.currentTime === 0) {
      video.currentTime = target;
    }
  }
}
