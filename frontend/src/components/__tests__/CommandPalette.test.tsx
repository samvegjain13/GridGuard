import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import CommandPalette, { fuzzyScore } from '../CommandPalette';
import { AuthProvider, useAuth } from '../../context/AuthContext';
import { ThemeProvider, useTheme } from '../../context/ThemeContext';

// The palette's demo-login commands call the auth API — mock the client.
vi.mock('../../api/client', () => ({
  default: {
    post: vi.fn().mockResolvedValue({ data: { access_token: 'test-token' } }),
    get: vi.fn().mockResolvedValue({
      data: {
        id: 'u1',
        display_name: 'Test User',
        effective_tier: 'BASIC',
        role: 'USER',
      },
    }),
  },
}));

function CtxProbe() {
  const { user } = useAuth();
  const { theme } = useTheme();
  // Expose context state for assertions
  (window as any).__testCtx = { tier: user?.effective_tier, theme };
  return null;
}

function Harness({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <ThemeProvider>
      <AuthProvider>
        <CtxProbe />
        <MemoryRouter>
          <CommandPalette open={open} onClose={onClose} />
        </MemoryRouter>
      </AuthProvider>
    </ThemeProvider>
  );
}

beforeEach(() => {
  localStorage.clear();
  (window as any).__testCtx = undefined;
});

describe('fuzzyScore', () => {
  it('ranks exact-prefix matches highest', () => {
    const a = fuzzyScore('budget', 'Budget Guardian')!;
    const b = fuzzyScore('budget', 'Energy Budget Overview')!;
    expect(a).toBeGreaterThan(b!);
    // a string with no match scores null
    expect(fuzzyScore('budget', 'Recurring doubt')).toBeNull();
  });

  it('rejects non-matches with null', () => {
    expect(fuzzyScore('xyz', 'Budget Guardian')).toBeNull();
  });

  it('still matches loose subsequences', () => {
    expect(fuzzyScore('hld', 'Household Overview page')!).toBeGreaterThan(0);
  });

  it('treats an empty query as a match-everything', () => {
    expect(fuzzyScore('', 'anything')).toBe(0);
  });
});

describe('CommandPalette', () => {
  it('renders nothing while closed', () => {
    render(<Harness open={false} onClose={() => {}} />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('lists the current tier pages and filters with fuzzy search', () => {
    render(<Harness open onClose={() => {}} />);
    // BASIC tier sidebar pages are present
    expect(screen.getByText('Household Overview')).toBeInTheDocument();
    expect(screen.getByText('Budget Guardian')).toBeInTheDocument();
    // Type a fuzzy query; unrelated pages drop out
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'budg' } });
    expect(screen.getByText('Budget Guardian')).toBeInTheDocument();
    expect(screen.queryByText('Household Overview')).not.toBeInTheDocument();
  });

  it('navigates on Enter with the highlighted result', () => {
    const onClose = vi.fn();
    render(<Harness open onClose={onClose} />);
    const input = screen.getByRole('textbox');
    fireEvent.change(input, { target: { value: 'alerts' } });
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Enter' });
    // Palette closes and the page command ran (navigation happened via router)
    expect(onClose).toHaveBeenCalled();
  });

  it('closes on Escape', () => {
    const onClose = vi.fn();
    render(<Harness open onClose={onClose} />);
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(onClose).toHaveBeenCalled();
  });

  it('offers demo quick-logins and the theme toggle', () => {
    render(<Harness open onClose={() => {}} />);
    expect(screen.getByText('Sign in as Basic — My Home')).toBeInTheDocument();
    expect(screen.getByText('Sign in as Pro — My Appliances')).toBeInTheDocument();
    expect(screen.getByText('Sign in as Enterprise — My Organization')).toBeInTheDocument();
    expect(screen.getByText('Switch to dark theme')).toBeInTheDocument();
  });

  it('cycles the highlighted row with arrow keys', () => {
    render(<Harness open onClose={() => {}} />);
    const dialog = screen.getByRole('dialog');
    const first = screen.getAllByRole('option')[0];
    fireEvent.keyDown(dialog, { key: 'ArrowDown' });
    const options = screen.getAllByRole('option');
    expect(options[1].getAttribute('aria-selected')).toBe('true');
    expect(first.getAttribute('aria-selected')).toBe('false');
    fireEvent.keyDown(dialog, { key: 'ArrowUp' });
    expect(screen.getAllByRole('option')[0].getAttribute('aria-selected')).toBe('true');
  });
});
