import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import NotFoundPage from '../NotFoundPage';

describe('NotFoundPage', () => {
  it('shows the branded 404 messaging in plain language', () => {
    render(
      <MemoryRouter>
        <NotFoundPage />
      </MemoryRouter>
    );
    expect(screen.getByText('ERROR 404 · PAGE NOT FOUND')).toBeInTheDocument();
    expect(screen.getByText("That page doesn't exist.")).toBeInTheDocument();
    expect(
      screen.getByText(/The link may be old or mistyped/i)
    ).toBeInTheDocument();
  });

  it('links back to the dashboard and the home page', () => {
    render(
      <MemoryRouter>
        <NotFoundPage />
      </MemoryRouter>
    );
    expect(screen.getByText('Go to my dashboard').closest('a')).toHaveAttribute('href', '/dashboard');
    expect(screen.getByText('Back to the home page').closest('a')).toHaveAttribute('href', '/');
  });
});
