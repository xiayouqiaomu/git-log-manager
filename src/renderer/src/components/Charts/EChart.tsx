import React, { useEffect, useRef } from 'react';
import * as echarts from 'echarts';

interface EChartProps {
  option: echarts.EChartsOption;
  height?: number | string;
  style?: React.CSSProperties;
}

const EChart: React.FC<EChartProps> = ({ option, height = 300, style }) => {
  const chartRef = useRef<HTMLDivElement>(null);
  const chartInstance = useRef<echarts.ECharts | null>(null);

  useEffect(() => {
    if (!chartRef.current) return;

    // Initialize chart
    chartInstance.current = echarts.init(chartRef.current);
    chartInstance.current.setOption(option);

    // Handle resize
    const handleResize = () => chartInstance.current?.resize();
    window.addEventListener('resize', handleResize);

    // Observe container size changes (for sidebar collapse etc.)
    const resizeObserver = new ResizeObserver(() => chartInstance.current?.resize());
    resizeObserver.observe(chartRef.current);

    return () => {
      window.removeEventListener('resize', handleResize);
      resizeObserver.disconnect();
      chartInstance.current?.dispose();
      chartInstance.current = null;
    };
  }, []);

  // Update option when it changes
  useEffect(() => {
    chartInstance.current?.setOption(option, true);
  }, [option]);

  return (
    <div
      ref={chartRef}
      style={{ width: '100%', height, ...style }}
    />
  );
};

export default EChart;
