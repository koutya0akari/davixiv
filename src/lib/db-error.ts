/**
 * データベースが書き込みをはっきり拒んだか.
 * 応答が届かなかった失敗では, 書き込みが済んでいるかもしれない. supabase-js はそれも error として返すが,
 * code は空か通信の失敗 (ECONNRESET など) になる. SQLSTATE か PostgREST の code があるときだけ拒まれたとみなす.
 * 接続が切れたことを表す 08xxx と 57Pxx も, 済んだかどうかわからない.
 */
export function isRejected(error: { code?: string | null }): boolean {
  const code = error.code ?? "";
  return /^PGRST\d+$/.test(code) || (/^[0-9A-Z]{5}$/.test(code) && /\d/.test(code) && !/^(08|57P)/.test(code));
}
