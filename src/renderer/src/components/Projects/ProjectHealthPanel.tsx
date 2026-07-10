import React from 'react';
import {
  Card, Tabs, Empty, Alert, Table, Tag, Button, Statistic, Spin,
} from 'antd';
import {
  CloseOutlined, ReloadOutlined,
  CheckCircleOutlined, ExclamationCircleOutlined,
} from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import dayjs from 'dayjs';
import relativeTime from 'dayjs/plugin/relativeTime';
import 'dayjs/locale/zh-cn';
import EChart from '../Charts/EChart';

dayjs.extend(relativeTime);
dayjs.locale('zh-cn');

interface DepIssue {
  name: string;
  currentVersion: string;
  expectedVersion: string;
  status: 'latest' | 'minor-behind' | 'major-behind' | 'inconsistent';
  suggestion: string;
}

interface DepScanResult {
  projectPath: string;
  projectName: string;
  deps: Record<string, string>;
  issues: DepIssue[];
  score: number;
}

interface CodeScaleData {
  weeks: { week: string; insertions: number; deletions: number; commits: number }[];
  totalFiles: number;
  netLines: number;
  recentActivity: number;
  score: number;
}

interface BranchScanResult {
  branches: { name: string; lastCommitDate: string; status: 'active' | 'merged-not-deleted' | 'zombie'; suggestion: string }[];
  totalCount: number;
  zombieCount: number;
  mergedNotDeletedCount: number;
  hasMainBranch: boolean;
  score: number;
}

interface HealthReport {
  projectId: number;
  projectPath: string;
  projectName: string;
  score: number;
  dependencies: DepScanResult;
  codeScale: CodeScaleData;
  branches: BranchScanResult;
  lastScanTime: string;
}

interface ProjectHealthPanelProps {
  project: { id: number; name: string; path: string };
  healthReport: HealthReport | null;
  onClose: () => void;
  onRescan: (projectId: number) => Promise<void>;
}

// ======================== 依赖状态标签 ========================

const DepStatusTag: React.FC<{ status: DepIssue['status'] }> = ({ status }) => {
  const config: Record<string, { color: string; label: string }> = {
    'latest': { color: 'green', label: '最新' },
    'minor-behind': { color: 'blue', label: '次版本落后' },
    'major-behind': { color: 'orange', label: '主版本落后' },
    'inconsistent': { color: 'red', label: '版本不一致' },
  };
  const c = config[status] || { color: 'default', label: status };
  return <Tag color={c.color}>{c.label}</Tag>;
};

// ======================== 分支状态标签 ========================

const BranchStatusTag: React.FC<{ status: BranchScanResult['branches'][0]['status'] }> = ({ status }) => {
  const config: Record<string, { color: string; label: string }> = {
    'active': { color: 'green', label: '活跃' },
    'merged-not-deleted': { color: 'blue', label: '已合并未删除' },
    'zombie': { color: 'red', label: '僵尸分支' },
  };
  const c = config[status] || { color: 'default', label: status };
  return <Tag color={c.color}>{c.label}</Tag>;
};

// ======================== Tab 1: 依赖健康 ========================

const DependencyTab: React.FC<{ deps: DepScanResult }> = ({ deps }) => {
  const issueCount = deps.issues.length;
  const totalDepCount = Object.keys(deps.deps).length;

  const columns: ColumnsType<DepIssue> = [
    { title: '依赖名', dataIndex: 'name', key: 'name', width: 180 },
    {
      title: '当前版本',
      dataIndex: 'currentVersion',
      key: 'currentVersion',
      render: (v: string) => <span style={{ fontFamily: 'var(--font-mono)', fontSize: '12px' }}>{v}</span>,
    },
    {
      title: '期望版本',
      dataIndex: 'expectedVersion',
      key: 'expectedVersion',
      render: (v: string) => <span style={{ fontFamily: 'var(--font-mono)', fontSize: '12px' }}>{v}</span>,
    },
    {
      title: '状态',
      dataIndex: 'status',
      key: 'status',
      width: 130,
      render: (s: DepIssue['status']) => <DepStatusTag status={s} />,
    },
    { title: '建议', dataIndex: 'suggestion', key: 'suggestion' },
  ];

  return (
    <div>
      <div style={{ display: 'flex', gap: '24px', marginBottom: '16px' }}>
        <Statistic title="总依赖数" value={totalDepCount} />
        <Statistic
          title="有问题的依赖"
          value={issueCount}
          valueStyle={{ color: issueCount > 0 ? 'var(--color-error)' : 'var(--color-primary)' }}
          prefix={issueCount > 0 ? <ExclamationCircleOutlined /> : <CheckCircleOutlined />}
        />
      </div>

      {issueCount > 0 ? (
        <Table
          columns={columns}
          dataSource={deps.issues}
          rowKey="name"
          size="small"
          pagination={false}
          style={{ marginTop: '8px' }}
        />
      ) : (
        <Alert message="所有依赖版本规范" type="success" showIcon />
      )}
    </div>
  );
};

// ======================== Tab 2: 代码规模趋势 ========================

const CodeScaleTab: React.FC<{ data: CodeScaleData }> = ({ data }) => {
  const chartOption = {
    backgroundColor: 'transparent',
    tooltip: {
      trigger: 'axis' as const,
      backgroundColor: '#2D2420',
      borderColor: '#DDD6C4',
      textStyle: { color: '#F5F0E8', fontSize: 13 },
    },
    legend: {
      data: ['新增行数', '删除行数'],
      bottom: 0,
      textStyle: { color: '#6B5E55' },
    },
    grid: { left: '3%', right: '4%', bottom: '40px', containLabel: true },
    xAxis: {
      type: 'category' as const,
      data: data.weeks.map(w => w.week),
      axisLabel: { rotate: 45, fontSize: 11, color: '#8C7E74' },
      axisLine: { lineStyle: { color: '#DDD6C4' } },
      axisTick: { show: false },
    },
    yAxis: {
      type: 'value' as const,
      axisLabel: { color: '#8C7E74', fontSize: 11 },
      splitLine: { lineStyle: { color: '#E8E0D0' } },
    },
    series: [
      {
        name: '新增行数',
        type: 'line' as const,
        data: data.weeks.map(w => w.insertions),
        smooth: true,
        areaStyle: { color: 'rgba(217,125,0,0.12)' },
        lineStyle: { color: 'var(--color-primary)' },
        itemStyle: { color: 'var(--color-primary)' },
      },
      {
        name: '删除行数',
        type: 'line' as const,
        data: data.weeks.map(w => w.deletions),
        smooth: true,
        areaStyle: { color: 'rgba(184,71,26,0.12)' },
        lineStyle: { color: 'var(--color-error)' },
        itemStyle: { color: 'var(--color-error)' },
      },
    ],
  };

  return (
    <div>
      <div style={{ display: 'flex', gap: '24px', marginBottom: '20px' }}>
        <Statistic title="总文件数" value={data.totalFiles} />
        <Statistic
          title="净增代码行"
          value={data.netLines}
          valueStyle={{ color: data.netLines >= 0 ? 'var(--color-primary)' : 'var(--color-error)' }}
        />
        <Statistic title="近30天活跃天数" value={data.recentActivity} />
      </div>

      {data.weeks.length > 0 && (
        <EChart option={chartOption} height={300} />
      )}
    </div>
  );
};

// ======================== Tab 3: 分支健康 ========================

const BranchTab: React.FC<{ data: BranchScanResult }> = ({ data }) => {
  const columns: ColumnsType<BranchScanResult['branches'][0]> = [
    {
      title: '分支名',
      dataIndex: 'name',
      key: 'name',
      width: 200,
      render: (v: string) => (
        <span style={{ fontFamily: 'var(--font-mono)', fontSize: '13px', fontWeight: 500 }}>{v}</span>
      ),
    },
    {
      title: '最后提交',
      dataIndex: 'lastCommitDate',
      key: 'lastCommitDate',
      width: 150,
      render: (v: string) => (v ? dayjs(v).fromNow() : '-'),
    },
    {
      title: '状态',
      dataIndex: 'status',
      key: 'status',
      width: 140,
      render: (s: BranchScanResult['branches'][0]['status']) => <BranchStatusTag status={s} />,
    },
    { title: '建议', dataIndex: 'suggestion', key: 'suggestion' },
  ];

  return (
    <div>
      <div style={{ display: 'flex', gap: '24px', marginBottom: '16px' }}>
        <Statistic title="分支总数" value={data.totalCount} />
        <Statistic
          title="僵尸分支"
          value={data.zombieCount}
          valueStyle={{ color: data.zombieCount > 0 ? 'var(--color-error)' : 'var(--color-primary)' }}
        />
        <Statistic
          title="已合并未删除"
          value={data.mergedNotDeletedCount}
          valueStyle={{ color: data.mergedNotDeletedCount > 0 ? 'var(--color-primary)' : 'var(--color-primary)' }}
        />
      </div>

      <Table
        columns={columns}
        dataSource={data.branches}
        rowKey="name"
        size="small"
        pagination={false}
      />
    </div>
  );
};

// ======================== 主面板 ========================

const ProjectHealthPanel: React.FC<ProjectHealthPanelProps> = ({
  project,
  healthReport,
  onClose,
  onRescan,
}) => {
  const [rescanning, setRescanning] = React.useState(false);

  const handleRescan = async () => {
    setRescanning(true);
    try {
      await onRescan(project.id);
    } finally {
      setRescanning(false);
    }
  };

  return (
    <Card
      style={{
        border: '1px solid var(--color-border)',
        borderRadius: '10px',
      }}
      styles={{ body: { padding: '0' } }}
      title={
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingRight: '8px' }}>
          <span style={{ fontWeight: 600, fontSize: '15px' }}>
            {project.name} · 体检详情
          </span>
          <div style={{ display: 'flex', gap: '8px' }}>
            <Button
              icon={<ReloadOutlined />}
              onClick={handleRescan}
              loading={rescanning}
            >
              重新扫描
            </Button>
            <Button
              icon={<CloseOutlined />}
              onClick={onClose}
              type="text"
            >
              收起
            </Button>
          </div>
        </div>
      }
    >
      {healthReport ? (
        <Tabs
          defaultActiveKey="deps"
          tabBarStyle={{ padding: '0 24px' }}
          items={[
            {
              key: 'deps',
              label: '依赖健康',
              children: (
                <div style={{ padding: '16px 24px' }}>
                  <DependencyTab deps={healthReport.dependencies} />
                </div>
              ),
            },
            {
              key: 'scale',
              label: '代码规模',
              children: (
                <div style={{ padding: '16px 24px' }}>
                  <CodeScaleTab data={healthReport.codeScale} />
                </div>
              ),
            },
            {
              key: 'branches',
              label: '分支健康',
              children: (
                <div style={{ padding: '16px 24px' }}>
                  <BranchTab data={healthReport.branches} />
                </div>
              ),
            },
          ]}
        />
      ) : (
        <div style={{ padding: '40px 0' }}>
          <Empty description="尚未扫描，请点击「重新扫描」按钮">
            <Button
              type="primary"
              icon={<ReloadOutlined />}
              onClick={handleRescan}
              loading={rescanning}
            >
              立即扫描
            </Button>
          </Empty>
        </div>
      )}
    </Card>
  );
};

export default ProjectHealthPanel;
