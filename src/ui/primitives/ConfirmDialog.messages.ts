/**
 * @module ui/primitives/ConfirmDialog.messages
 * @purpose English/Dutch wording the shared ConfirmDialog adds around a feature's own heading, body and confirm label.
 * @conventions Co-located `{ en, nl }` catalogue read through `useMessages()`; only what the primitive itself says, never a screen's wording.
 * @exports confirmDialogMessages
 */
const en = { cancel: 'Cancel', close: 'Close without changing anything' };
const nl: typeof en = { cancel: 'Annuleren', close: 'Sluiten zonder iets te wijzigen' };

export const confirmDialogMessages = { en, nl };
