import { TestBed } from '@angular/core/testing';
import { environment } from '../../../environments/environment';
import { AboutComponent } from './about.component';

describe('AboutComponent', () => {
  const original = { ...environment };

  afterEach(() => {
    environment.commitHash = original.commitHash;
    environment.appVersion = original.appVersion;
    environment.buildDate = original.buildDate;
  });

  it('shows the version and linked commit hash', () => {
    environment.commitHash = 'abc123456789';
    environment.appVersion = '1.2.3';
    environment.buildDate = '2026-08-29T10:00:16.000Z';

    const fixture = TestBed.createComponent(AboutComponent);

    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Watch List v1.2.3');
    expect(fixture.nativeElement.textContent).toContain('abc1234');
    const link = fixture.nativeElement.querySelector(
      'a[href="https://github.com/CodeWithMa/watch-list/commit/abc123456789"]',
    ) as HTMLAnchorElement;
    expect(link).not.toBeNull();
    expect(link.textContent).toContain('abc1234');
  });

  it('shows no link when the commit is unknown', () => {
    environment.commitHash = 'unknown';
    environment.appVersion = 'unknown';
    environment.buildDate = 'unknown';

    const fixture = TestBed.createComponent(AboutComponent);

    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Watch List vunknown');
    expect(fixture.nativeElement.textContent).toContain('unknown');
    const link = fixture.nativeElement.querySelector(
      'a[href*="github.com/CodeWithMa/watch-list/commit"]',
    );
    expect(link).toBeNull();
  });

  it('shows the build date', () => {
    environment.commitHash = 'abc123456789';
    environment.appVersion = '1.2.3';
    environment.buildDate = '2026-08-29T10:00:16.000Z';

    const fixture = TestBed.createComponent(AboutComponent);

    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('— Built');
    expect(fixture.nativeElement.textContent).toContain('2026');
    expect(fixture.nativeElement.textContent).toContain('Aug');
  });

  it('shows an unknown build date', () => {
    environment.commitHash = 'abc123456789';
    environment.appVersion = '1.2.3';
    environment.buildDate = 'unknown';

    const fixture = TestBed.createComponent(AboutComponent);

    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('— Built');
    expect(fixture.nativeElement.textContent).toContain('unknown');
  });
});
