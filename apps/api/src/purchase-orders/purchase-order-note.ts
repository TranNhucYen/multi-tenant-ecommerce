export const stopReceivingTag = '[Dừng nhận phần còn lại]';

export function isReceivingStopped(note: string | null | undefined) {
  return note?.split(/\r?\n/).includes(stopReceivingTag) ?? false;
}
