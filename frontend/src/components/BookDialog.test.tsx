import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/client';
import { aBooking, anEvent } from '../test/fixtures';
import { BookDialog } from './BookDialog';

describe('BookDialog (S6-12, S6-13, A#35)', () => {
  const setup = (book = vi.fn().mockResolvedValue(aBooking())) => {
    const onBooked = vi.fn();
    render(<BookDialog event={anEvent({ seatsAvailable: 5 })} book={book} onBooked={onBooked} onClose={vi.fn()} />);
    const input = screen.getByLabelText(/tickets/i);
    const confirm = screen.getByRole('button', { name: /confirm booking/i });
    return { book, onBooked, input, confirm };
  };

  it('starts at 1 ticket and shows the total in ₹ before confirming', async () => {
    const { input } = setup();

    expect(input).toHaveValue(1);
    expect(screen.getByText('₹1,500')).toBeInTheDocument();

    await userEvent.clear(input);
    await userEvent.type(input, '3');
    expect(screen.getByText('₹4,500')).toBeInTheDocument();
  });

  it.each(['0', '6', '1.5'])('disables confirming for %s tickets of 5 seats', async (value) => {
    const { input, confirm } = setup();

    await userEvent.clear(input);
    await userEvent.type(input, value);

    expect(confirm).toBeDisabled();
  });

  it('books the chosen number of tickets and reports the booking', async () => {
    const { input, confirm, book, onBooked } = setup();

    await userEvent.clear(input);
    await userEvent.type(input, '2');
    await userEvent.click(confirm);

    expect(book).toHaveBeenCalledWith(2);
    expect(onBooked).toHaveBeenCalledWith(expect.objectContaining({ id: 'b1' }));
  });

  it('shows a message chosen by the error code when the server refuses (the server decides, A#15)', async () => {
    const refused = vi
      .fn()
      .mockRejectedValue(new ApiError(409, 'INSUFFICIENT_SEATS', 'Not enough seats', 'Only 1 seat left.'));
    const { confirm } = setup(refused);

    await userEvent.click(confirm);

    expect(await screen.findByRole('alert')).toHaveTextContent(/not enough seats left/i);
  });
});
