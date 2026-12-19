import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { MessageService } from 'primeng/api';

import { App } from './app';
import { routes } from './app.routes';

describe('App', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [provideRouter(routes), provideTranslateService(), MessageService],
    }).compileComponents();
  });

  it('should create the app', () => {
    const fixture = TestBed.createComponent(App);
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('should render the home page on the default route', async () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();

    await TestBed.inject(Router).navigateByUrl('/');
    await fixture.whenStable();
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    const text = (compiled.textContent ?? '').replace(/\s+/g, ' ');
    const headline = compiled.querySelector('h1')?.textContent ?? '';
    expect(headline).toContain('De la idea');
    expect(headline).toContain('al video');
    expect(headline).toContain('terminado');
    expect(compiled.querySelector('header img')?.getAttribute('alt')).toContain('Synappta');
    expect(compiled.querySelector('.hero__video')).toBeTruthy();
    expect(text).toContain('Crear mi primera pieza');
    expect(text).toContain('Empezar ahora');
  });
});
