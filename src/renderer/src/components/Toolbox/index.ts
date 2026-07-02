import JsonFormatter from './JsonFormatter';
import RegexTester from './RegexTester';
import TimestampConverter from './TimestampConverter';
import Base64Codec from './Base64Codec';
import GradientGenerator from './GradientGenerator';

export interface ToolDefinition {
  id: string;
  name: string;
  description: string;
  category: string;
  component: React.ComponentType;
}

export const tools: ToolDefinition[] = [
  {
    id: 'json-formatter',
    name: 'JSON 格式化',
    description: '格式化、压缩、校验JSON',
    category: '文本处理',
    component: JsonFormatter,
  },
  {
    id: 'regex-tester',
    name: '正则测试器',
    description: '实时正则匹配与捕获',
    category: '文本处理',
    component: RegexTester,
  },
  {
    id: 'timestamp-converter',
    name: '时间戳转换',
    description: '时间戳与日期互转',
    category: '时间工具',
    component: TimestampConverter,
  },
  {
    id: 'base64-codec',
    name: 'Base64 编解码',
    description: 'Base64编码与解码',
    category: '编码转换',
    component: Base64Codec,
  },
  {
    id: 'gradient-generator',
    name: '渐变背景生成',
    description: '随机CSS渐变配色',
    category: '视觉工具',
    component: GradientGenerator,
  },
];

export const defaultFavorites = ['json-formatter', 'timestamp-converter', 'regex-tester'];
