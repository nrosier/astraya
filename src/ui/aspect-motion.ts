/**
 * @module aspect-motion
 * @purpose Pure mapping from an aspect's motion state (#2087) to the text label a screen shows and the CSS class suffix it carries.
 * @conventions The label is always text, so the state reads without colour; the caller passes the labels in, so this file holds no English and no catalogue; a legacy aspect with only the `applying` boolean keeps its old label via `aspectMotionOf`; no React and no DOM.
 * @exports AspectMotionLabels, AspectMotionPresentation, aspectMotionPresentation, aspectMotionPresentationOf
 */
import { type AspectMotion, aspectMotionOf } from '../astrology/aspects.js';

/** The four visible labels, one per motion state, supplied by the caller's catalogue. */
export interface AspectMotionLabels {
  readonly applying: string;
  readonly separating: string;
  readonly exact: string;
  readonly indeterminate: string;
}

/** What a screen shows for a motion state: the text label and the CSS class suffix. */
export interface AspectMotionPresentation {
  readonly label: string;
  /** The CSS class suffix: `applying`, `separating`, `exact` or `indeterminate`. */
  readonly modifier: AspectMotion;
}

/** The label and class suffix for a motion state. */
export function aspectMotionPresentation(motion: AspectMotion, labels: AspectMotionLabels): AspectMotionPresentation {
  return { label: labels[motion], modifier: motion };
}

/**
 * The label and class suffix for a stored aspect. Accepts the legacy shape (`applying` only) as
 * well as the current one, via `aspectMotionOf`, so saved results keep their label (#2087).
 */
export function aspectMotionPresentationOf(
  aspect: { readonly applying: boolean; readonly motion?: AspectMotion },
  labels: AspectMotionLabels,
): AspectMotionPresentation {
  return aspectMotionPresentation(aspectMotionOf(aspect), labels);
}
