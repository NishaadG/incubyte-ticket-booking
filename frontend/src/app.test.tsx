import { render, screen, waitFor } from '@testing-library/react';
import { delay, http, HttpResponse } from 'msw';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { describe, expect, it } from 'vitest';
import { routes } from './routes';
import { SESSION_KEY } from './session/session-storage';
import { server } from './test/msw-server';

const renderAt = (path: string) =>
  render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: [path] })} />);

describe('app routing and session (S6-01, S6-05, S6-06a)', () => {
  it('sends a visitor who is not logged in to the login page (A#14)', async () => {
    server.use(http.get('*/api/health', () => HttpResponse.json({ status: 'ok' })));

    renderAt('/');

    expect(await screen.findByRole('heading', { name: /log in/i })).toBeInTheDocument();
  });

  it('on a 401 clears the stored session and goes to the login page (S6-05, A#21)', async () => {
    localStorage.setItem(
      SESSION_KEY,
      JSON.stringify({ token: 'expired', user: { id: 'u1', name: 'Asha', email: 'a@x.com', role: 'user' } }),
    );
    server.use(
      http.get('*/api/events', () =>
        HttpResponse.json({ status: 401, code: 'UNAUTHENTICATED', title: 'Login required' }, { status: 401 }),
      ),
      http.get('*/api/health', () => HttpResponse.json({ status: 'ok' })),
    );

    renderAt('/');

    expect(await screen.findByRole('heading', { name: /log in/i })).toBeInTheDocument();
    expect(localStorage.getItem(SESSION_KEY)).toBeNull();
  });

  it('says the server is waking up, with the form disabled, until /api/health answers (S6-06a, A#37)', async () => {
    server.use(
      http.get('*/api/health', async () => {
        await delay(150);
        return HttpResponse.json({ status: 'ok' });
      }),
    );

    renderAt('/login');

    expect(await screen.findByText(/waking the server up/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^log in$/i })).toBeDisabled();

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /^log in$/i })).toBeEnabled();
    });
    expect(screen.queryByText(/waking the server up/i)).not.toBeInTheDocument();
  });
});
