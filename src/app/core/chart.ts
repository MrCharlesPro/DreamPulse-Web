import { Chart, registerables } from 'chart.js';

Chart.register(...registerables);
Chart.defaults.color = '#9aa3d6';
Chart.defaults.font.family = "'Manrope', system-ui, sans-serif";

export { Chart };
