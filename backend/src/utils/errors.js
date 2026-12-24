/** Error yang pesannya aman ditampilkan ke pengguna. */
class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

module.exports = { ApiError };
