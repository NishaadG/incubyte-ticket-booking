import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { anEvent, NOW } from '../test/fixtures';
import { EventCard } from './EventCard';

describe('EventCard (S6-07, S6-11)', () => {
  it('shows the name, venue, price in ₹ and seats left, with an enabled Book button', async () => {
    const onBook = vi.fn();
    render(<EventCard event={anEvent()} now={NOW} onBook={onBook} />);

    expect(screen.getByRole('heading', { name: 'Monsoon Beats Live' })).toBeInTheDocument();
    expect(screen.getByText('NSCI Dome, Mumbai')).toBeInTheDocument();
    expect(screen.getByText('₹1,500')).toBeInTheDocument();
    expect(screen.getByText('5 seats left')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: /book/i }));
    expect(onBook).toHaveBeenCalledWith(expect.objectContaining({ id: 'e1' }));
  });

  it('disables Book and says "Sold out" when no seats are left', () => {
    render(<EventCard event={anEvent({ seatsAvailable: 0 })} now={NOW} onBook={vi.fn()} />);

    expect(screen.getByRole('button', { name: /book/i })).toBeDisabled();
    expect(screen.getByText('Sold out')).toBeInTheDocument();
  });

  it('disables Book and says "Started" once the event has started by the browser clock', () => {
    render(<EventCard event={anEvent({ startsAt: '2027-01-15T09:00:00.000Z' })} now={NOW} onBook={vi.fn()} />);

    expect(screen.getByRole('button', { name: /book/i })).toBeDisabled();
    expect(screen.getByText('Started')).toBeInTheDocument();
  });
});
