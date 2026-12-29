import tailwindcss from 'tailwindcss';
import autoprefixer from 'autoprefixer';
import { withinApp } from './postcss.within-app.js';

export default {
  plugins: [tailwindcss, autoprefixer, withinApp],
};
