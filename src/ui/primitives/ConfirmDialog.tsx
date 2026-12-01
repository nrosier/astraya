/**
 * @module ui/primitives/ConfirmDialog
 * @purpose Confirmation of one named action: a heading and a body that name the object and the consequence, Cancel, then a danger or primary confirm button.
 * @conventions A thin wrapper over `StagedDialog` (native `<dialog>`, focus trap, Escape and backdrop cancel). Controlled: the caller owns `open` and closes it from both `onConfirm` and `onCancel`. Focus returns to `returnFocusTo` when it closes; where the confirmed action removes that trigger, focus has nowhere to go and no fallback is added. The confirm tone defaults to `danger`; `primary` is for an action that adds rather than destroys. Strings from the caller are already translated; the Cancel and close wording comes from `ConfirmDialog.messages.ts`.
 * @exports ConfirmDialog, ConfirmDialogProps
 */
import { useMessages } from '../messages.js';
import { Button } from './Button.js';
import { confirmDialogMessages } from './ConfirmDialog.messages.js';
import { StagedDialog } from './StagedDialog.js';

export interface ConfirmDialogProps {
  readonly open: boolean;
  readonly heading: string;
  /** Names the object and the consequence. */
  readonly body: string;
  readonly confirmLabel: string;
  readonly onConfirm: () => void;
  readonly onCancel: () => void;
  /** Focus returns here when the dialog closes. */
  readonly returnFocusTo: React.RefObject<HTMLElement | null>;
  readonly tone?: 'danger' | 'primary';
  readonly busy?: boolean;
  readonly busyLabel?: string;
}

export function ConfirmDialog({
  open,
  heading,
  body,
  confirmLabel,
  onConfirm,
  onCancel,
  returnFocusTo,
  tone,
  busy,
  busyLabel,
}: ConfirmDialogProps): React.JSX.Element {
  const t = useMessages(confirmDialogMessages);
  return (
    <StagedDialog
      open={open}
      heading={heading}
      closeLabel={t.close}
      onDiscard={onCancel}
      returnFocusTo={returnFocusTo}
      dialogClassName="settings-card confirm-dialog"
      footer={
        <div className="settings-card-footer-group">
          <Button onClick={onCancel}>{t.cancel}</Button>
          <Button
            variant={tone ?? 'danger'}
            busy={busy ?? false}
            {...(busyLabel === undefined ? {} : { busyLabel })}
            onClick={onConfirm}
          >
            {confirmLabel}
          </Button>
        </div>
      }
    >
      <p>{body}</p>
    </StagedDialog>
  );
}
