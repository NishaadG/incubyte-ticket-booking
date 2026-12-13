import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { aBooking, NOW } from '../test/fixtures';
import { BookingItem } from './BookingItem';

describe('BookingItem (S6-14 to S6-16)', () => {
  it('shows its status as text, tickets and total, with Cancel for a confirmed upcoming booking', async () => {
    const onCancel = vi.fn();
    render(<BookingItem booking={aBooking()} now={NOW} onCancel={onCancel} />);

    expect(screen.getByText('Confirmed')).toBeInTheDocument();
    expect(screen.getByText(/2 tickets/)).toBeInTheDocument();
    expect(screen.getByText('₹3,000')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: /cancel/i }));
    expect(onCancel).toHaveBeenCalledWith(expect.objectContaining({ id: 'b1' }));
  });

  it('has no Cancel button on a cancelled booking', () => {
    render(<BookingItem booking={aBooking({ status: 'cancelled' })} now={NOW} onCancel={vi.fn()} />);

    expect(screen.getByText('Cancelled')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /cancel/i })).not.toBeInTheDocument();
  });

  it('has no Cancel button once the event has started', () => {
    const started = aBooking({ event: { ...aBooking().event, startsAt: '2027-01-15T09:00:00.000Z' } });
    render(<BookingItem booking={started} now={NOW} onCancel={vi.fn()} />);

    expect(screen.queryByRole('button', { name: /cancel/i })).not.toBeInTheDocument();
  });

  it('notes when the organiser cancelled the event (A#16)', () => {
    render(
      <BookingItem
        booking={aBooking({ status: 'cancelled', eventCancelledByOrganiser: true })}
        now={NOW}
        onCancel={vi.fn()}
      />,
    );

    expect(screen.getByText('This event was cancelled by the organiser.')).toBeInTheDocument();
  });
});
