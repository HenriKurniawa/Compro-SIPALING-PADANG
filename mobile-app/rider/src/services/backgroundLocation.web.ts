/** Browser tidak bisa mengirim lokasi di latar belakang. */
export async function startBackgroundLocation(): Promise<boolean> {
  return false;
}
export async function stopBackgroundLocation(): Promise<void> {}
