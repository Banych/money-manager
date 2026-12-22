import {
  GoogleLogo,
  SignInLoading,
  SignInRedirecting,
} from '@/components/auth/signin-states';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

const render = (component: FunctionComponent) =>
  renderToStaticMarkup(createElement(component));

const count = (html: string, text: string) => html.split(text).length - 1;

describe('GoogleLogo', () => {
  it('is hidden from screen readers and never focusable', () => {
    const html = render(GoogleLogo);
    expect(html).toMatch(/^<svg /);
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain('focusable="false"');
  });

  it('keeps its look', () => {
    const html = render(GoogleLogo);
    expect(html).toContain('class="mr-3 h-5 w-5"');
    expect(html).toContain('viewBox="0 0 24 24"');
    expect(count(html, '<path ')).toBe(4);
  });
});

describe('SignInLoading', () => {
  it('announces its text as a status', () => {
    const html = render(SignInLoading);
    expect(count(html, 'role="status"')).toBe(1);
    expect(html).toContain(
      '<p role="status" class="mt-4 text-center text-muted-foreground">Loading...</p>'
    );
  });

  it('hides the spinner, which only draws a border', () => {
    expect(render(SignInLoading)).toContain(
      '<div aria-hidden="true" class="h-8 w-8 animate-spin rounded-full border-b-2 border-primary"></div>'
    );
  });
});

describe('SignInRedirecting', () => {
  it('announces its text as a status', () => {
    const html = render(SignInRedirecting);
    expect(count(html, 'role="status"')).toBe(1);
    expect(html).toContain(
      '<p role="status" class="mt-4 text-center text-muted-foreground">Redirecting...</p>'
    );
  });

  it('hides the spinner, which only draws a border', () => {
    expect(render(SignInRedirecting)).toContain(
      '<div aria-hidden="true" class="h-8 w-8 animate-spin rounded-full border-b-2 border-income"></div>'
    );
  });
});
