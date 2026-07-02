import React, { useEffect, useState } from 'react';
import { Progress, Typography, Spin } from 'antd';
import { DeleteOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import relativeTime from 'dayjs/plugin/relativeTime';
import 'dayjs/locale/zh-cn';

dayjs.extend(relativeTime);
dayjs.locale('zh-cn');

const { Title, Text } = Typography;

interface ProjectCardProps {
  project: { id: number; name: string; path: string; last_sync_time?: string };
  healthReport?: HealthReport;
  isSelected: boolean;
  onClick: () => void;
  onDoubleClick: () => void;
  onDelete: () => void;
}

interface HealthReport {
  projectId: number;
  projectPath: string;
  projectName: string;
  score: number;
  dependencies: any;
  codeScale: any;
  branches: any;
  lastScanTime: string;
}

const ProjectCard: React.FC<ProjectCardProps> = ({
  project,
  healthReport,
  isSelected,
  onClick,
  onDoubleClick,
  onDelete,
}) => {
  const [hovered, setHovered] = useState(false);
  const [lastCommitDate, setLastCommitDate] = useState<string>('');
  const [totalCommits, setTotalCommits] = useState<number | null>(null);
  const [statsLoading, setStatsLoading] = useState(true);

  // 查询最新提交时间和总提交数
  useEffect(() => {
    let cancelled = false;
    const loadStats = async () => {
      try {
        const api = window.electronAPI;
        if (!api) return;

        const [dateResult, countResult] = await Promise.all([
          api.dbQuery('SELECT MAX(date) as lastDate FROM commits WHERE project_id=?', [project.id]),
          api.dbQuery('SELECT COUNT(*) as count FROM commits WHERE project_id=?', [project.id]),
        ]);

        if (cancelled) return;

        const dates = dateResult as any[] | undefined;
        const counts = countResult as any[] | undefined;
        if (dates && dates.length > 0 && dates[0].lastDate) {
          setLastCommitDate(dayjs(dates[0].lastDate).fromNow());
        }
        if (counts && counts.length > 0) {
          setTotalCommits(counts[0].count);
        }
      } catch (err) {
        console.error(`加载项目 ${project.id} 统计失败:`, err);
      } finally {
        if (!cancelled) {
          setStatsLoading(false);
        }
      }
    };

    loadStats();
    return () => { cancelled = true; };
  }, [project.id]);

  const score = healthReport?.score;
  const getScoreColor = (s: number | undefined) => {
    if (s === undefined) return undefined;
    if (s >= 80) return '#10b981';
    if (s >= 60) return '#faad14';
    return '#ff4d4f';
  };

  const handleDeleteClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    onDelete();
  };

  return (
    <div
      onClick={onClick}
      onDoubleClick={onDoubleClick}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      style={{
        position: 'relative',
        border: `1px solid ${isSelected ? 'var(--color-primary)' : 'var(--color-border)'}`,
        borderRadius: '8px',
        padding: '20px',
        cursor: 'pointer',
        transition: 'all 200ms ease',
        background: isSelected ? 'var(--color-primary-50)' : 'var(--color-bg)',
        boxShadow: isSelected ? 'var(--shadow-md)' : hovered ? 'var(--shadow-lg)' : 'var(--shadow-sm)',
        transform: hovered ? 'translateY(-2px)' : 'translateY(0)',
        minHeight: '200px',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      {/* 删除按钮 - 悬停时显示 */}
      <div
        onClick={handleDeleteClick}
        style={{
          position: 'absolute',
          bottom: '12px',
          right: '12px',
          width: '32px',
          height: '32px',
          borderRadius: '6px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          cursor: 'pointer',
          background: '#ff4d4f',
          color: '#fff',
          opacity: hovered ? 1 : 0,
          transition: 'opacity 200ms ease',
          zIndex: 2,
        }}
        title="删除项目"
      >
        <DeleteOutlined style={{ fontSize: '14px' }} />
      </div>

      {/* 项目名称 */}
      <Title
        level={5}
        style={{
          margin: 0,
          marginBottom: '8px',
          fontSize: '16px',
          fontWeight: 600,
          color: 'var(--color-text)',
          lineHeight: 1.4,
        }}
      >
        {project.name}
      </Title>

      {/* 路径 */}
      <Text
        type="secondary"
        style={{
          fontSize: '12px',
          color: 'var(--color-text-tertiary)',
          fontFamily: 'var(--font-mono)',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
          marginBottom: '16px',
          display: 'block',
        }}
        title={project.path}
      >
        {project.path}
      </Text>

      {/* 健康分区域 */}
      {healthReport ? (
        <div style={{ marginBottom: '16px' }}>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '4px', marginBottom: '8px' }}>
            <span
              style={{
                fontSize: '28px',
                fontWeight: 700,
                color: getScoreColor(score),
                lineHeight: 1,
              }}
            >
              {score}
            </span>
            <Text type="secondary" style={{ fontSize: '13px' }}>/100</Text>
          </div>
          <Progress
            percent={score}
            strokeColor={getScoreColor(score)}
            showInfo={false}
            size="small"
            style={{ marginBottom: '4px' }}
          />
        </div>
      ) : (
        <div style={{ marginBottom: '16px', color: 'var(--color-text-tertiary)', fontSize: '13px' }}>
          未扫描
        </div>
      )}

      {/* 统计信息 */}
      <div style={{ marginTop: 'auto', fontSize: '12px', color: 'var(--color-text-secondary)' }}>
        {statsLoading ? (
          <Spin size="small" />
        ) : (
          <>
            {lastCommitDate && (
              <div style={{ marginBottom: '4px' }}>最近提交: {lastCommitDate}</div>
            )}
            {totalCommits !== null && (
              <div>总提交数: {totalCommits}</div>
            )}
          </>
        )}
      </div>
    </div>
  );
};

export default ProjectCard;
