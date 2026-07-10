import React, { useEffect, useState, useMemo } from 'react';
import { Card, Typography, Spin, Empty, Button } from 'antd';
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

dayjs.extend(relativeTime);
dayjs.locale('zh-cn');

const { Text } = Typography;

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
      <Text type="secondary" style={{ fontSize: '13px', fontWeight: 500 }}>{label}</Text>
      <div style={{ width: '36px', height: '36px', borderRadius: '8px', background: iconBg, color: iconColor, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '18px' }}>
        {icon}
      </div>
    </div>
    <div style={{ fontSize: '30px', fontWeight: 700, color: 'var(--color-text)', lineHeight: 1, marginBottom: '6px' }}>{value}</div>
    {trend && (
      <Text type={trendUp ? 'success' : 'secondary'} style={{ fontSize: '12px' }}>
        {trendUp ? '↑ ' : ''}{trend}
      </Text>
    )}
  </Card>
);

interface CommitRow {
  id: number;
  hash: string;
  short_hash: string;
  author_name: string;
  author_email: string;
  message: string;
  date: string;
  project_name: string;
  files_changed: number;
  insertions: number;
  deletions: number;
}

const Dashboard: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState({
    totalCommits: 0,
    thisWeek: 0,
    projectCount: 0,
    activeDays: 0,
  });
  const [recentCommits, setRecentCommits] = useState<CommitRow[]>([]);
  const [trendData, setTrendData] = useState<{ date: string; count: number }[]>([]);
  const [projectDist, setProjectDist] = useState<{ name: string; value: number }[]>([]);
  const [identities, setIdentities] = useState<{ name: string; email: string }[]>([]);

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
        recent,
        trend,
        dist,
        ids,
      ] = await Promise.all([
        api.dbQuery('SELECT COUNT(*) as c FROM commits') as Promise<{ c: number }[]>,
        api.dbQuery('SELECT COUNT(*) as c FROM commits WHERE date >= ?', [weekStart]) as Promise<{ c: number }[]>,
        api.projectList() as Promise<any[]>,
        api.dbQuery('SELECT COUNT(DISTINCT substr(date, 1, 10)) as c FROM commits WHERE date >= ?', [yearStart]) as Promise<{ c: number }[]>,
        api.dbQuery(
          `SELECT c.*, p.name as project_name FROM commits c
           JOIN projects p ON c.project_id = p.id
           ORDER BY c.date DESC LIMIT 10`
        ) as Promise<CommitRow[]>,
        api.dbQuery(
          `SELECT substr(date, 1, 10) as d, COUNT(*) as c FROM commits
           WHERE date >= ? GROUP BY d ORDER BY d`,
          [trendStart]
        ) as Promise<{ d: string; c: number }[]>,
        api.dbQuery(
          `SELECT p.name as name, COUNT(*) as value FROM commits c
           JOIN projects p ON c.project_id = p.id GROUP BY p.name ORDER BY value DESC LIMIT 8`
        ) as Promise<{ name: string; value: number }[]>,
        api.dbQuery('SELECT name, email FROM identities WHERE is_active = 1') as Promise<{ name: string; email: string }[]>,
      ]);

      setStats({
        totalCommits: totalRes[0]?.c || 0,
        thisWeek: weekRes[0]?.c || 0,
        projectCount: projects.length,
        activeDays: activeDaysRes[0]?.c || 0,
      });
      setRecentCommits(recent);
      setTrendData(trend.map(t => ({ date: t.d, count: t.c })));
      setProjectDist(dist);
      setIdentities(ids);
    } catch (err) {
      console.error('加载数据失败:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const isMe = (authorName: string, authorEmail: string) => {
    return identities.some(i => i.name === authorName && i.email === authorEmail);
  };

  // ECharts option for trend bar chart
  const trendOption = useMemo(() => ({
    backgroundColor: 'transparent',
    grid: { top: 20, right: 16, bottom: 30, left: 40 },
    tooltip: {
      trigger: 'axis' as const,
      backgroundColor: '#2D2420',
      borderColor: '#DDD6C4',
      textStyle: { color: '#F5F0E8', fontSize: 13 },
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
      axisLine: { lineStyle: { color: '#DDD6C4' } },
      axisLabel: { color: '#8C7E74', fontSize: 11 },
      axisTick: { show: false },
    },
    yAxis: {
      type: 'value' as const,
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: { color: '#8C7E74', fontSize: 11 },
      splitLine: { lineStyle: { color: '#E8E0D0' } },
    },
    series: [{
      type: 'bar' as const,
      data: trendData.map(t => t.count),
      barWidth: '55%',
      emphasis: {
        itemStyle: { color: '#D97D00' },
      },
      itemStyle: {
        borderRadius: [4, 4, 0, 0],
        color: {
          type: 'linear' as const,
          x: 0, y: 0, x2: 0, y2: 1,
          colorStops: [
            { offset: 0, color: '#D97D00' },
            { offset: 1, color: '#B86800' },
          ],
        },
      },
    }],
  }), [trendData]);

  // ECharts option for project distribution donut chart
  const distOption = useMemo(() => {
    const palette = ['#D97D00', '#C57000', '#B86800', '#A86000', '#C58030', '#D99B30', '#E0A840', '#BA6A00'];
    return {
      backgroundColor: 'transparent',
      tooltip: {
        trigger: 'item' as const,
        backgroundColor: '#2D2420',
        borderColor: '#DDD6C4',
        textStyle: { color: '#F5F0E8', fontSize: 13 },
        formatter: '{b}: {c} ({d}%)',
      },
      legend: {
        orient: 'vertical' as const,
        right: 8,
        top: 'center' as const,
        textStyle: { color: '#6B5E55', fontSize: 12 },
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
  }, [projectDist]);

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
          <h1 style={{ fontSize: '22px', fontWeight: 700, margin: 0, marginBottom: '4px' }}>数据总览</h1>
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
          iconColor="#D97D00"
          iconBg="rgba(217,125,0,0.08)"
        />
        <StatCard
          label="本周提交"
          value={stats.thisWeek}
          trend="本周新增"
          trendUp={stats.thisWeek > 0}
          icon={<FileTextOutlined />}
          iconColor="#D97D00"
          iconBg="rgba(217,125,0,0.08)"
        />
        <StatCard
          label="管理项目"
          value={stats.projectCount}
          trend={`共 ${stats.projectCount} 个本地仓库`}
          icon={<FolderOutlined />}
          iconColor="#D97D00"
          iconBg="rgba(217,125,0,0.08)"
        />
        <StatCard
          label="活跃天数"
          value={stats.activeDays}
          trend="今年累计活跃天数"
          icon={<FireOutlined />}
          iconColor="#D97D00"
          iconBg="rgba(217,125,0,0.08)"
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

      {/* Recent Commits */}
      <Card
        title="最近提交"
        extra={<Text type="secondary" style={{ fontSize: '12px' }}>共 {recentCommits.length} 条</Text>}
        style={{ borderRadius: '10px', border: '1px solid var(--color-border)' }}
      >
        {recentCommits.length === 0 ? (
          <Empty description="暂无提交记录，请先添加项目" style={{ padding: '30px 0' }} />
        ) : (
          <div>
            {recentCommits.map((commit) => (
              <CommitListItem
                key={commit.id}
                commit={commit}
                mine={isMe(commit.author_name, commit.author_email)}
              />
            ))}
          </div>
        )}
      </Card>
    </div>
  );
};

interface CommitListItemProps {
  commit: CommitRow;
  mine: boolean;
}

const CommitListItem: React.FC<CommitListItemProps> = ({ commit, mine }) => {
  return (
    <div
      style={{
        padding: '14px 16px',
        border: '1px solid var(--color-border-light)',
        borderRadius: '8px',
        marginBottom: '8px',
        background: 'transparent',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px' }}>
        <div
          style={{
            width: '32px',
            height: '32px',
            borderRadius: '50%',
            background: mine ? 'var(--color-primary-100)' : 'var(--color-bg-tertiary)',
            color: mine ? 'var(--color-primary)' : 'var(--color-text-secondary)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: '14px',
            fontWeight: 600,
            flexShrink: 0,
          }}
        >
          {commit.author_name?.charAt(0) || '?'}
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px', flexWrap: 'wrap' }}>
            <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--color-text)' }}>{commit.author_name}</span>
            {mine && (
              <span
                style={{
                  display: 'inline-flex',
                  padding: '1px 8px',
                  borderRadius: '4px',
                  fontSize: '11px',
                  fontWeight: 600,
                  background: 'var(--color-me-tag-bg)',
                  color: 'var(--color-me-tag-text)',
                }}
              >
                我
              </span>
            )}
            <span
              style={{
                fontSize: '12px',
                color: 'var(--color-text-secondary)',
                background: 'var(--color-bg-tertiary)',
                padding: '1px 8px',
                borderRadius: '4px',
              }}
            >
              {commit.project_name}
            </span>
            <span style={{ marginLeft: 'auto', fontSize: '12px', color: 'var(--color-text-tertiary)', whiteSpace: 'nowrap' }}>
              {dayjs(commit.date).fromNow()}
            </span>
          </div>
          <div style={{ fontSize: '14px', color: 'var(--color-text)', marginBottom: '4px', lineHeight: 1.5 }}>
            {commit.message}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', fontSize: '12px', color: 'var(--color-text-tertiary)' }}>
            <span style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', background: 'var(--color-bg-tertiary)', padding: '1px 6px', borderRadius: '4px' }}>
              {commit.short_hash}
            </span>
            <span>📄 {commit.files_changed || 0} 个文件</span>
            {commit.insertions > 0 && <span style={{ color: 'var(--color-success)' }}>+{commit.insertions}</span>}
            {commit.deletions > 0 && <span style={{ color: 'var(--color-error)' }}>−{commit.deletions}</span>}
          </div>
        </div>
      </div>
    </div>
  );
};

export default Dashboard;
