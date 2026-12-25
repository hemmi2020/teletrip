/**
 * Escape regex special characters before passing user input to MongoDB $regex.
 */
const escapeRegex = (str) => String(str || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

module.exports = { escapeRegex };
