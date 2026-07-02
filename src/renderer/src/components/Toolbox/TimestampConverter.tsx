import React, { useState, useMemo, useCallback } from 'react';
import { Input, Segmented, Button, Space, Typography, Descriptions } from 'antd';
import { ClockCircleOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import relativeTime from 'dayjs/plugin/relativeTime';

dayjs.extend(utc);
dayjs.extend(relativeTime);

const { Text } = Typography;

const TimestampConverter: React.FC = () => {
  const [input, setInput] = useState('');
  const [timezone, setTimezone] = useState<string>('local');

  const parsed = useMemo(() => {
    if (!input.trim()) return null;
    const trimmed = input.trim();

    // Try numeric timestamp
    if (/^-?\d+$/.test(trimmed)) {
      let num = parseInt(trimmed, 10);
      // Auto-detect: if > 1000000000000 (year 33658+), treat as milliseconds
      const isMs = Math.abs(num) > 1_000_000_000_000;
      if (!isMs) {
        num = num * 1000;
      }
      const d = dayjs(num);
      return {
        iso: d.toISOString(),
        formatted: d.format('YYYY-MM-DD HH:mm:ss'),
        unixSeconds: d.unix(),
        unixMs: d.valueOf(),
        relative: d.fromNow(),
        raw: d,
      };
    }

    // Try date string
    const d = dayjs(trimmed);
    if (d.isValid() && trimmed.length > 3) {
      return {
        iso: d.toISOString(),
        formatted: d.format('YYYY-MM-DD HH:mm:ss'),
        unixSeconds: d.unix(),
        unixMs: d.valueOf(),
        relative: d.fromNow(),
        raw: d,
      };
    }

    return null;
  }, [input]);

  const nowClick = useCallback(() => {
    const now = dayjs();
    setInput(String(now.unix()));
  }, []);

  const displayDate = useMemo(() => {
    if (!parsed) return null;
    if (timezone === 'utc') {
      return parsed.raw.utc();
    }
    return parsed.raw;
  }, [parsed, timezone]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div>
        <Text type="secondary" style={{ fontSize: '12px', marginBottom: '6px', display: 'block' }}>
          输入时间戳或日期字符串
        </Text>
        <Space.Compact style={{ width: '100%' }}>
          <Input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="例: 1700000000 或 2024-01-01 00:00:00"
            style={{ fontFamily: 'var(--font-mono)', fontSize: '14px' }}
          />
          <Button icon={<ClockCircleOutlined />} onClick={nowClick}>
            当前时间
          </Button>
        </Space.Compact>
      </div>

      <div>
        <Text type="secondary" style={{ fontSize: '12px', marginBottom: '8px', display: 'block' }}>
          时区
        </Text>
        <Segmented
          options={[
            { label: '本地', value: 'local' },
            { label: 'UTC', value: 'utc' },
          ]}
          value={timezone}
          onChange={(val) => setTimezone(val as string)}
        />
      </div>

      {parsed && displayDate ? (
        <Descriptions
          column={1}
          size="small"
          bordered
          labelStyle={{
            fontWeight: 600,
            fontSize: '13px',
            color: 'var(--color-text-secondary)',
            background: 'var(--color-bg-secondary)',
            width: '140px',
          }}
          contentStyle={{
            fontFamily: 'var(--font-mono)',
            fontSize: '13px',
          }}
        >
          <Descriptions.Item label="ISO 8601">
            {displayDate.toISOString()}
          </Descriptions.Item>
          <Descriptions.Item label="日期时间">
            {displayDate.format('YYYY-MM-DD HH:mm:ss')}
          </Descriptions.Item>
          <Descriptions.Item label="Unix 秒">
            {displayDate.unix()}
          </Descriptions.Item>
          <Descriptions.Item label="Unix 毫秒">
            {displayDate.valueOf()}
          </Descriptions.Item>
          <Descriptions.Item label="相对时间">
            {parsed.raw.fromNow()}
          </Descriptions.Item>
        </Descriptions>
      ) : (
        <div
          style={{
            padding: '32px',
            textAlign: 'center',
            color: 'var(--color-text-tertiary)',
            background: 'var(--color-bg-secondary)',
            borderRadius: '8px',
            border: '1px dashed var(--color-border)',
          }}
        >
          输入时间戳或日期字符串以查看转换结果
        </div>
      )}
    </div>
  );
};

export default TimestampConverter;
