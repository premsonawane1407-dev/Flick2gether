import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Icon } from './Icon';
import { getRoomByCode } from '../services/rooms';

type RoomDialogProps = {
  open: boolean;
  onClose: () => void;
  onCreateRoom: () => void;
  onJoinRoom: (path: string) => void;
};

export function RoomDialog({ open, onClose, onCreateRoom, onJoinRoom }: RoomDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [roomCode, setRoomCode] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  useEffect(() => {
    setMessage('');
  }, [open]);

  function updateCode(value: string) {
    const digits = value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    setRoomCode(digits.length > 3 ? `${digits.slice(0, 3)}-${digits.slice(3)}` : digits);
    setMessage('');
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setMessage('');
    try {
      const result = await getRoomByCode(roomCode);
      onJoinRoom(`/room/${result.room.id}/lobby?code=${encodeURIComponent(result.room.roomCode)}`);
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : 'That room could not be found. Check the code and try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="room-dialog"
      aria-labelledby="room-dialog-title"
      onClose={onClose}
      onClick={(event) => {
        if (event.target === dialogRef.current) onClose();
      }}
    >
      <div className="room-dialog__topline">
        <span className="room-dialog__mark"><Icon name="film" /></span>
        <button className="icon-button" type="button" aria-label="Close" onClick={onClose}><Icon name="close" /></button>
      </div>
      <div className="room-dialog__content">
        <p className="eyebrow">Your people are one link away</p>
        <h2 id="room-dialog-title">Come on in.</h2>
        <p className="room-dialog__intro">Enter the room code your host shared with you.</p>
        <div className="room-dialog__switch" role="group" aria-label="Room action">
          <button type="button" onClick={onCreateRoom}>Create a room</button>
          <button type="button" className="is-active" aria-current="page">Join a room</button>
        </div>
        <form className="room-form" onSubmit={(event) => void handleSubmit(event)}>
          <label className="field">
            <span>Room code</span>
            <input value={roomCode} onChange={(event) => updateCode(event.target.value)} placeholder="e.g. ABC-234" pattern="[A-Za-z0-9]{3}-[A-Za-z0-9]{3}" maxLength={7} autoComplete="off" required autoFocus />
          </label>
          <p className="form-note"><Icon name="lock" /> Room codes work when the host has enabled code entry.</p>
          <button className="button button--primary room-form__submit" type="submit" disabled={busy}>{busy ? 'Finding the room…' : 'Find my room'}<Icon name="arrow" /></button>
          {message && <p className="form-status" role="alert">{message}</p>}
        </form>
        <p className="room-dialog__footnote">This opens the room lobby. Shared playback is part of the next stage.</p>
      </div>
    </dialog>
  );
}
