import React, { useEffect, useState, useMemo } from 'react';
import { Card, Spin, Empty, Button } from 'antd';
import {
  BarChartOutlined,
  FileTextOutlined,
  FolderOutlined,
  FireOutlined,
  ReloadOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import relativeTime from 'dayjs/plugin/relativeTime';
import 'dayjs/locale/zh-cn';
import EChart from '../components/Charts/EChart';
import { useTheme } from '../contexts/ThemeContext';

dayjs.extend(relativeTime);
dayjs.locale('zh-cn');

interface StatCardProps {
  label: string;
  value: string | number;
  trend?: string;
  trendUp?: boolean;
  icon: React.ReactNode;
  iconColor: string;
  iconBg: string;
}

const StatCard: React.FC<StatCardProps> = ({ label, value, trend, trendUp, icon, iconColor, iconBg }) => (
  <Card
    style={{ borderRadius: '10px', border: '1px solid var(--color-border)' }}
    styles={{ body: { padding: '20px' } }}
    hoverable
  >
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '12px' }}>
      <span style={{ fontSize: '13px', fontWeight: 500, color: 'var(--color-text-secondary)' }}>{label}</span>
      <div style={{ width: '36px', height: '36px', borderRadius: '8px', background: iconBg, color: iconColor, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '18px' }}>
        {icon}
      </div>
    </div>
    <div style={{ fontSize: '30px', fontWeight: 700, color: 'var(--color-text)', lineHeight: 1, marginBottom: '6px' }}>{value}</div>
    {trend && (
      <span style={{ fontSize: '12px', color: trendUp ? 'var(--color-success)' : 'var(--color-text-secondary)' }}>
        {trendUp ? '↑ ' : ''}{trend}
      </span>
    )}
  </Card>
);

const Dashboard: React.FC = () => {
  const { isDark } = useTheme();
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState({
    totalCommits: 0,
    thisWeek: 0,
    projectCount: 0,
    activeDays: 0,
  });
  const [trendData, setTrendData] = useState<{ date: string; count: number }[]>([]);
  const [projectDist, setProjectDist] = useState<{ name: string; value: number }[]>([]);

  const loadData = async () => {
    try {
      setLoading(true);
      const api = window.electronAPI;
      if (!api) return;

      const weekStart = dayjs().startOf('week').format('YYYY-MM-DD');
      const trendStart = dayjs().subtract(13, 'day').format('YYYY-MM-DD');
      const yearStart = dayjs().startOf('year').format('YYYY-MM-DD');

      const [
        totalRes,
        weekRes,
        projects,
        activeDaysRes,
        trend,
        dist,
      ] = await Promise.all([
        api.dbQuery('SELECT COUNT(*) as c FROM commits') as Promise<{ c: number }[]>,
        api.dbQuery('SELECT COUNT(*) as c FROM commits WHERE date >= ?', [weekStart]) as Promise<{ c: number }[]>,
        api.projectList() as Promise<any[]>,
        api.dbQuery('SELECT COUNT(DISTINCT substr(date, 1, 10)) as c FROM commits WHERE date >= ?', [yearStart]) as Promise<{ c: number }[]>,
        api.dbQuery(
          `SELECT substr(date, 1, 10) as d, COUNT(*) as c FROM commits
           WHERE date >= ? GROUP BY d ORDER BY d`,
          [trendStart]
        ) as Promise<{ d: string; c: number }[]>,
        api.dbQuery(
          `SELECT p.name as name, COUNT(*) as value FROM commits c
           JOIN projects p ON c.project_id = p.id GROUP BY p.name ORDER BY value DESC LIMIT 8`
        ) as Promise<{ name: string; value: number }[]>,
      ]);

      setStats({
        totalCommits: totalRes[0]?.c || 0,
        thisWeek: weekRes[0]?.c || 0,
        projectCount: projects.length,
        activeDays: activeDaysRes[0]?.c || 0,
      });
      setTrendData(trend.map(t => ({ date: t.d, count: t.c })));
      setProjectDist(dist);
    } catch (err) {
      console.error('加载数据失败:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  // ECharts option for trend bar chart
  const trendOption = useMemo(() => ({
    backgroundColor: 'transparent',
    grid: { top: 20, right: 16, bottom: 30, left: 40 },
    tooltip: {
      trigger: 'axis' as const,
      backgroundColor: isDark ? '#2D2A27' : '#2D2420',
      borderColor: isDark ? '#3A3733' : '#DDD6C4',
      textStyle: { color: isDark ? '#E8E0D0' : '#F5F0E8', fontSize: 13 },
      formatter: (params: any) => {
        const p = params[0];
        return `${p.name}<br/>提交数: <b>${p.value}</b>`;
      },
    },
    xAxis: {
      type: 'category' as const,
      data: trendData.map(t => {
        const parts = String(t.date).split('-');
        return parts.length === 3 ? parts[1] + '/' + parts[2] : String(t.date);
      }),
      axisLine: { lineStyle: { color: isDark ? '#3A3733' : '#DDD6C4' } },
      axisLabel: { color: isDark ? '#8C7E74' : '#8C7E74', fontSize: 11 },
      axisTick: { show: false },
    },
    yAxis: {
      type: 'value' as const,
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: { color: isDark ? '#8C7E74' : '#8C7E74', fontSize: 11 },
      splitLine: { lineStyle: { color: isDark ? '#3A3733' : '#E8E0D0' } },
    },
    series: [{
      type: 'bar' as const,
      data: trendData.map(t => t.count),
      barWidth: '55%',
      emphasis: {
        itemStyle: { color: isDark ? '#E89030' : '#D97D00' },
      },
      itemStyle: {
        borderRadius: [4, 4, 0, 0],
        color: {
          type: 'linear' as const,
          x: 0, y: 0, x2: 0, y2: 1,
          colorStops: [
            { offset: 0, color: isDark ? '#E89030' : '#D97D00' },
            { offset: 1, color: isDark ? '#F0A040' : '#B86800' },
          ],
        },
      },
    }],
  }), [trendData, isDark]);

  // ECharts option for project distribution donut chart
  const distOption = useMemo(() => {
    const palette = ['#D97D00', '#C57000', '#B86800', '#A86000', '#C58030', '#D99B30', '#E0A840', '#BA6A00'];
    return {
      backgroundColor: 'transparent',
      tooltip: {
        trigger: 'item' as const,
        backgroundColor: isDark ? '#2D2A27' : '#2D2420',
        borderColor: isDark ? '#3A3733' : '#DDD6C4',
        textStyle: { color: isDark ? '#E8E0D0' : '#F5F0E8', fontSize: 13 },
        formatter: '{b}: {c} ({d}%)',
      },
      legend: {
        orient: 'vertical' as const,
        right: 8,
        top: 'center' as const,
        textStyle: { color: isDark ? '#B8AEA0' : '#6B5E55', fontSize: 12 },
        itemWidth: 10,
        itemHeight: 10,
      },
      series: [{
        type: 'pie' as const,
        radius: ['52%', '78%'],
        center: ['38%', '50%'],
        avoidLabelOverlap: false,
        label: { show: false },
        labelLine: { show: false },
        emphasis: {
          itemStyle: { shadowBlur: 10, shadowColor: 'rgba(217, 125, 0, 0.3)' },
        },
        data: projectDist.map((d, i) => ({
          name: d.name,
          value: d.value,
          itemStyle: { color: palette[i % palette.length] },
        })),
      }],
    };
  }, [projectDist, isDark]);

  if (loading) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100%' }}>
        <Spin size="large" />
      </div>
    );
  }

  return (
    <div style={{ padding: '28px 32px', overflow: 'auto', height: '100%' }}>
      <div style={{ marginBottom: '24px', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
        <div>
          <h1 style={{ fontSize: '22px', fontWeight: 700, margin: 0, marginBottom: '4px', color: 'var(--color-text)' }}>数据总览</h1>
          <p style={{ fontSize: '14px', color: 'var(--color-text-secondary)', margin: 0 }}>概览你的 Git 提交活动</p>
        </div>
        <Button icon={<ReloadOutlined />} onClick={loadData} loading={loading}>刷新数据</Button>
      </div>

      {/* Stats Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '16px', marginBottom: '20px' }}>
        <StatCard
          label="总提交"
          value={stats.totalCommits.toLocaleString()}
          trend="全部项目累计"
          icon={<BarChartOutlined />}
          iconColor="var(--color-primary)"
          iconBg="var(--color-primary-50)"
        />
        <StatCard
          label="本周提交"
          value={stats.thisWeek}
          trend="本周新增"
          trendUp={stats.thisWeek > 0}
          icon={<FileTextOutlined />}
          iconColor="var(--color-primary)"
          iconBg="var(--color-primary-50)"
        />
        <StatCard
          label="管理项目"
          value={stats.projectCount}
          trend={`共 ${stats.projectCount} 个本地仓库`}
          icon={<FolderOutlined />}
          iconColor="var(--color-primary)"
          iconBg="var(--color-primary-50)"
        />
        <StatCard
          label="活跃天数"
          value={stats.activeDays}
          trend="今年累计活跃天数"
          icon={<FireOutlined />}
          iconColor="var(--color-primary)"
          iconBg="var(--color-primary-50)"
        />
      </div>

      {/* Charts Row */}
      <div style={{ display: 'grid', gridTemplateColumns: '1.6fr 1fr', gap: '16px', marginBottom: '20px' }}>
        <Card
          title="提交趋势（近 14 天）"
          style={{ borderRadius: '10px', border: '1px solid var(--color-border)' }}
          styles={{ body: { padding: '16px 12px 8px' } }}
        >
          {trendData.length === 0 ? (
            <Empty description="暂无数据" style={{ padding: '40px 0' }} />
          ) : (
            <EChart option={trendOption} height={260} />
          )}
        </Card>
        <Card
          title="项目分布"
          style={{ borderRadius: '10px', border: '1px solid var(--color-border)' }}
          styles={{ body: { padding: '16px 12px 8px' } }}
        >
          {projectDist.length === 0 ? (
            <Empty description="暂无数据" style={{ padding: '40px 0' }} />
          ) : (
            <EChart option={distOption} height={260} />
          )}
        </Card>
      </div>
    </div>
  );
};

export default Dashboard;
