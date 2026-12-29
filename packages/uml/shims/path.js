/** What the services use of Node's `path`, for paths with `/`. */
const join = (...parts) => parts.join('/').split('/').reduce((done, part) => {
  if (part === '..' && done.length > 0) return done.slice(0, -1);
  return part && part !== '.' ? [...done, part] : done;
}, []).join('/');
const basename = (path) => path.split('/').filter(Boolean).at(-1) ?? '';
const dirname = (path) => path.split('/').slice(0, -1).join('/') || '.';
const path = { join, basename, dirname };
export default { ...path, posix: path };
