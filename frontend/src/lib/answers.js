/** Event registration answers as one line of text; a drawn signature is shown as the word "Signed". */
import { isDrawnSignature } from "./constants";

export const answerText = (answers) => Object.values(answers || {}).map((a) => `${a.label}: ${isDrawnSignature(a.value) ? "Signed" : a.value}`).join("; ");
