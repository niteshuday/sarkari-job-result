import { Chart as ChartJS, registerables } from 'chart.js';
import { useEffect, useRef } from 'react';
import type { JobPosting } from '../../shared/types';

ChartJS.register(...registerables);

interface VacancyChartsProps {
  jobs: JobPosting[];
  isDark: boolean;
}

export function VacancyCharts({ jobs, isDark }: VacancyChartsProps) {
  const barCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const doughnutCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!barCanvasRef.current || !doughnutCanvasRef.current) return;

    const byCategory = new Map<string, { vacancies: number; count: number }>();
    for (const job of jobs) {
      const prev = byCategory.get(job.category) ?? { vacancies: 0, count: 0 };
      byCategory.set(job.category, {
        vacancies: prev.vacancies + job.totalVacancies,
        count: prev.count + 1,
      });
    }

    const labels = Array.from(byCategory.keys()).map((name) =>
      name.replace(' Jobs', '')
    );
    const vacanciesData = Array.from(byCategory.values()).map((v) => v.vacancies);
    const countData = Array.from(byCategory.values()).map((v) => v.count);

    const textColor = isDark ? '#cbd5e1' : '#334155';
    const gridColor = isDark ? 'rgba(148, 163, 184, 0.14)' : 'rgba(15, 23, 42, 0.08)';

    const palette = [
      '#1e3a8a',
      '#d97706',
      '#0f766e',
      '#2563eb',
      '#b45309',
      '#047857',
      '#475569',
      '#0284c7',
    ];

    const barChart = new ChartJS(barCanvasRef.current, {
      type: 'bar',
      data: {
        labels,
        datasets: [
          {
            label: 'Total Vacancies',
            data: vacanciesData,
            backgroundColor: isDark ? 'rgba(245, 158, 11, 0.78)' : 'rgba(30, 58, 138, 0.85)',
            borderRadius: 6,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
        },
        scales: {
          x: {
            ticks: { color: textColor, font: { size: 11 } },
            grid: { display: false },
          },
          y: {
            ticks: { color: textColor, font: { size: 11 } },
            grid: { color: gridColor },
          },
        },
      },
    });

    const doughnutChart = new ChartJS(doughnutCanvasRef.current, {
      type: 'doughnut',
      data: {
        labels,
        datasets: [
          {
            label: 'Notifications',
            data: countData,
            backgroundColor: palette,
            borderWidth: 0,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '62%',
        plugins: {
          legend: {
            position: 'bottom',
            labels: {
              color: textColor,
              boxWidth: 10,
              padding: 12,
              font: { size: 11 },
            },
          },
        },
      },
    });

    return () => {
      barChart.destroy();
      doughnutChart.destroy();
    };
  }, [jobs, isDark]);

  return (
    <section className="glass-surface rounded-2xl p-6">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-5">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
            Vacancy Statistics &amp; Sector Distribution
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Live breakdown of active government openings by recruiting authority
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <h3 className="text-xs font-semibold text-slate-600 dark:text-slate-300 mb-3">
            Open Vacancies by Sector
          </h3>
          <div className="h-64 w-full">
            <canvas ref={barCanvasRef} aria-label="Vacancies by sector bar chart" />
          </div>
        </div>

        <div className="lg:col-span-5">
          <h3 className="text-xs font-semibold text-slate-600 dark:text-slate-300 mb-3">
            Active Notifications Share
          </h3>
          <div className="h-64 w-full">
            <canvas ref={doughnutCanvasRef} aria-label="Active notifications share chart" />
          </div>
        </div>
      </div>
    </section>
  );
}
