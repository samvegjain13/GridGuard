import '@testing-library/jest-dom/vitest';

// jsdom lacks matchMedia — the app's responsive hooks need it.
if (!window.matchMedia) {
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
}

// jsdom lacks scrollIntoView
Element.prototype.scrollIntoView = Element.prototype.scrollIntoView || (() => {});
