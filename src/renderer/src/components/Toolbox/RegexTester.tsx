import React, { useState, useMemo, useCallback } from 'react';
import { Input, Checkbox, Space, Typography, Empty, Table } from 'antd';

const { TextArea } = Input;
const { Text, Title, Paragraph } = Typography;

interface MatchResult {
  key: number;
  index: number;
  content: string;
  groups: string[];
}

const RegexTester: React.FC = () => {
  const [pattern, setPattern] = useState('');
  const [flags, setFlags] = useState<string[]>(['g']);
  const [testText, setTestText] = useState('');

  const flagOptions = [
    { label: 'g (全局)', value: 'g' },
    { label: 'i (忽略大小写)', value: 'i' },
    { label: 'm (多行)', value: 'm' },
    { label: 's (dotAll)', value: 's' },
    { label: 'u (Unicode)', value: 'u' },
  ];

  const matches = useMemo(() => {
    if (!pattern || !testText) return [];
    try {
      const flagStr = flags.join('');
      const regex = new RegExp(pattern, flagStr);
      if (!flagStr.includes('g')) {
        const m = regex.exec(testText);
        if (!m) return [];
        const groups: string[] = [];
        for (let i = 1; i < m.length; i++) {
          groups.push(m[i] ?? '');
        }
        return [
          {
            key: 0,
            index: 0,
            content: m[0],
            groups,
          },
        ];
      }
      const results: MatchResult[] = [];
      let match: RegExpExecArray | null;
      let idx = 0;
      while ((match = regex.exec(testText)) !== null) {
        const groups: string[] = [];
        for (let i = 1; i < match.length; i++) {
          groups.push(match[i] ?? '');
        }
        results.push({
          key: idx,
          index: idx,
          content: match[0],
          groups,
        });
        idx++;
        if (match[0] === '') {
          regex.lastIndex++;
        }
      }
      return results;
    } catch {
      return [];
    }
  }, [pattern, flags, testText]);

  const hasGroups = useMemo(() => matches.some((m) => m.groups.length > 0), [matches]);

  const highlightText = useCallback(() => {
    if (!pattern || !testText || matches.length === 0) {
      return [<span key="0">{testText}</span>];
    }
    try {
      const flagStr = flags.join('').replace('g', '');
      const regex = new RegExp(pattern, flagStr + 'g');
      const parts: React.ReactNode[] = [];
      let lastIndex = 0;
      let match: RegExpExecArray | null;
      let key = 0;
      while ((match = regex.exec(testText)) !== null) {
        if (match.index > lastIndex) {
          parts.push(<span key={key++}>{testText.substring(lastIndex, match.index)}</span>);
        }
        parts.push(
          <span
            key={key++}
            style={{
              background: 'var(--color-primary-200)',
              borderRadius: '2px',
              padding: '0 2px',
            }}
          >
            {match[0]}
          </span>
        );
        lastIndex = regex.lastIndex;
        if (match[0] === '') {
          regex.lastIndex++;
        }
      }
      if (lastIndex < testText.length) {
        parts.push(<span key={key++}>{testText.substring(lastIndex)}</span>);
      }
      return parts;
    } catch {
      return [<span key="0">{testText}</span>];
    }
  }, [pattern, flags, testText, matches]);

  const isValid = useMemo(() => {
    if (!pattern) return true;
    try {
      new RegExp(pattern);
      return true;
    } catch {
      return false;
    }
  }, [pattern]);

  const columns = [
    { title: '#', dataIndex: 'index', key: 'index', width: 50 },
    { title: '匹配内容', dataIndex: 'content', key: 'content', fontFamily: 'var(--font-mono)' },
  ];

  const groupColumns = [
    { title: '#', dataIndex: 'index', key: 'index', width: 50 },
    { title: '匹配内容', dataIndex: 'content', key: 'content' },
    ...(hasGroups
      ? Array.from({ length: Math.max(...matches.map((m) => m.groups.length)) }).map((_, i) => ({
          title: `分组 ${i + 1}`,
          key: `group-${i}`,
          render: (_: unknown, record: MatchResult) =>
            record.groups[i] !== undefined ? record.groups[i] : '-',
        }))
      : []),
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', height: '100%' }}>
      <div>
        <Text type="secondary" style={{ fontSize: '12px', marginBottom: '6px', display: 'block' }}>
          正则表达式
        </Text>
        <Input
          value={pattern}
          onChange={(e) => setPattern(e.target.value)}
          placeholder="/pattern/"
          prefix={<Text style={{ fontFamily: 'var(--font-mono)', color: 'var(--color-text-tertiary)' }}>/</Text>}
          status={!isValid ? 'error' : undefined}
          style={{ fontFamily: 'var(--font-mono)', fontSize: '14px' }}
        />
        {!isValid && (
          <Text type="danger" style={{ fontSize: '12px' }}>
            无效的正则表达式
          </Text>
        )}
        <Checkbox.Group
          options={flagOptions}
          value={flags}
          onChange={(vals) => setFlags(vals as string[])}
          style={{ marginTop: '8px' }}
        />
      </div>

      <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
        <Text type="secondary" style={{ fontSize: '12px', marginBottom: '6px' }}>
          测试文本
        </Text>
        <TextArea
          value={testText}
          onChange={(e) => setTestText(e.target.value)}
          placeholder="输入测试文本..."
          style={{ flex: 1, resize: 'none' }}
        />

        <div style={{ marginTop: '8px', padding: '12px', background: 'var(--color-bg-secondary)', borderRadius: '8px', border: '1px solid var(--color-border)', minHeight: '60px', maxHeight: '180px', overflow: 'auto' }}>
          <Text type="secondary" style={{ fontSize: '11px', marginBottom: '4px', display: 'block' }}>
            高亮预览
          </Text>
          <Paragraph
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: '13px',
              whiteSpace: 'pre-wrap',
              wordBreak: 'break-all',
              margin: 0,
              lineHeight: 1.8,
            }}
          >
            {highlightText()}
          </Paragraph>
        </div>
      </div>

      <div style={{ maxHeight: '250px', overflow: 'auto' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
          <Text style={{ fontWeight: 600, fontSize: '13px' }}>
            匹配结果
          </Text>
          {matches.length > 0 && (
            <Text type="secondary" style={{ fontSize: '12px' }}>
              共 {matches.length} 条
            </Text>
          )}
        </div>

        {matches.length === 0 ? (
          <Empty
            description="暂无匹配"
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            style={{ padding: '8px 0' }}
          />
        ) : (
          <Table
            dataSource={matches}
            columns={hasGroups ? groupColumns : columns}
            pagination={false}
            size="small"
            rowKey="key"
            scroll={{ x: 'max-content' }}
            locale={{ emptyText: '暂无匹配' }}
          />
        )}
      </div>
    </div>
  );
};

export default RegexTester;
