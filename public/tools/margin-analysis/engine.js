/**
 * 单车指标变动归因：读文件、认字段、算结构和费率。不碰页面，界面在 app.js。
 */
(() => {
const DEFAULT_DIMENSION_NAMES = {
    Dim_A: '大区', Dim_B: '国家', Dim_C: '品牌',
    Dim_D: '品牌市场', Dim_E: '经营模式', Dim_F: '业务单元',
    Dim_G: '车型', Dim_H: '燃油品类'
};

const NON_ANALYSIS_DIMENSION_HEADERS = ['数据口径', '口径', '版本', '备注', '说明', '单位'];

const ALL_DIMENSIONS = Array.from({ length: 20 }, (_, index) => `Dim_${String.fromCharCode(65 + index)}`);

const ATTRIBUTION_METHOD_LAYERED = 'layered';
const ATTRIBUTION_METHOD_BOTTOM_UP = 'bottom-up';
const METRIC_DISPLAY_NUMBER = 'number';
const METRIC_DISPLAY_PERCENT = 'percent';
const MONTH_ALIASES = ['月份', '年月', '期间', 'month', 'period', '日期', 'date'];

const VOLUME_ALIASES = ['销量', '机器销量', '销售数量', '销售量', 'sales volume', '批发量', '零售量', '交付量', '台数', 'volume', 'qty'];

const SharedFinanceCore = globalThis.FinanceCore;
const OperatingDetailTemplates = globalThis.FinanceOperatingDetailTemplates
    || (typeof module !== 'undefined' && module.exports
        // eslint-disable-next-line @typescript-eslint/no-require-imports -- Static browser tool also exposes a Node test entrypoint.
        ? require('../shared/operating-detail-templates.js')
        : null);

if (!SharedFinanceCore) throw new Error('共享财务解析模块加载失败');
if (!OperatingDetailTemplates) throw new Error('共享经营明细模板模块加载失败');

const TEMPLATE_HEADERS = OperatingDetailTemplates.OPERATING_DETAIL_HEADERS.slice();

const TEMPLATE_ROLE_ROW = TEMPLATE_HEADERS.map((header) => {
    if (header === '销量') return '分母';
    if (['净收入', '成本', '边际'].includes(header)) return '分子';
    return '';
});

TEMPLATE_ROLE_ROW[0] = '指标角色';

const TEMPLATE_HEADER_NOTE = '可直接修改标题行；请保留“月份”和一列“分母”。单车归因不需要填写预算/实际口径，基期和当期通过“月份”选择。“备注”用于记录业务解释，不参与默认归因下钻。业务字段会结合表头、样本类型和指标角色识别，可直接插入或删除维度列；所有维度字段应逐行填写完整，销量、净收入、成本、边际等数值可以填写 0。Excel 模板在“字段字典”工作表标记分母和分子，旧文件中的“指标角色”行仍可识别。为兼容附属金额行，分母留空仍按 0 处理；整列为空的字段默认不使用，可以在“字段用途”里调整。成本等扣减项建议按负数填写；如果要看比率指标，可把“净收入”等列标为分母，把“毛利”等列标为分子，并在“数据与设置”里把数值格式选成百分比。';

// 中文 Excel 直接另存的 CSV 通常是 GBK，不是合法 UTF-8 时按 GB18030 读取
function decodeCsvText(buffer) {
    const bytes = new Uint8Array(buffer);
    if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
    try {
        return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch {
        return new TextDecoder('gb18030').decode(bytes);
    }
}

function getTemplateRows() {
    return OperatingDetailTemplates.getOperatingDetailTemplateRowsForModel('margin-analysis');
}

function createTemplateWorksheet(XLSXRuntime, rows, headers) {
    const values = [
        headers,
        ...rows.map(row => headers.map(header => row[header] ?? ''))
    ];
    const worksheet = XLSXRuntime.utils.aoa_to_sheet(values);
    worksheet['!cols'] = headers.map((header) => {
        const contentWidth = rows.reduce(
            (width, row) => Math.max(width, String(row[header] ?? '').length + 2),
            String(header).length + 4
        );
        return { wch: Math.max(12, Math.min(28, contentWidth)) };
    });
    worksheet['!autofilter'] = {
        ref: XLSXRuntime.utils.encode_range({
            s: { r: 0, c: 0 },
            e: { r: values.length - 1, c: headers.length - 1 }
        })
    };
    headers.forEach((_, columnIndex) => {
        const cell = worksheet[XLSXRuntime.utils.encode_cell({ r: 0, c: columnIndex })];
        if (!cell) return;
        cell.s = {
            font: { bold: true, color: { rgb: 'FFFFFF' } },
            fill: { fgColor: { rgb: '5C8FBA' } },
            alignment: { vertical: 'center', horizontal: 'center', wrapText: true }
        };
    });
    return worksheet;
}

function createTemplateInfoWorksheet(XLSXRuntime, rows, widths) {
    const worksheet = XLSXRuntime.utils.aoa_to_sheet(rows);
    const columnCount = rows.reduce((count, row) => Math.max(count, row.length), 0);
    worksheet['!cols'] = Array.from({ length: columnCount }, (_, columnIndex) => ({
        wch: widths?.[columnIndex] || Math.max(
            12,
            Math.min(72, rows.reduce(
                (width, row) => Math.max(width, String(row[columnIndex] ?? '').length + 2),
                12
            ))
        )
    }));
    worksheet['!autofilter'] = {
        ref: XLSXRuntime.utils.encode_range({
            s: { r: 0, c: 0 },
            e: { r: Math.max(0, rows.length - 1), c: Math.max(0, columnCount - 1) }
        })
    };
    return worksheet;
}

function buildXlsxTemplateWorkbook(XLSXRuntime) {
    if (!XLSXRuntime?.utils) throw new Error('Excel 组件加载失败');
    const workbook = XLSXRuntime.utils.book_new();
    const dataSheet = createTemplateWorksheet(XLSXRuntime, getTemplateRows(), TEMPLATE_HEADERS);
    const instructionSheet = createTemplateInfoWorksheet(
        XLSXRuntime,
        OperatingDetailTemplates.getOperatingDetailInstructionRowsForModel('margin-analysis'),
        [16, 72]
    );
    const dictionarySheet = createTemplateInfoWorksheet(
        XLSXRuntime,
        OperatingDetailTemplates.OPERATING_DETAIL_FIELD_DICTIONARY_ROWS,
        [16, 14, 10, 24, 18, 14, 14, 56]
    );
    XLSXRuntime.utils.book_append_sheet(workbook, dataSheet, '经营明细');
    XLSXRuntime.utils.book_append_sheet(workbook, instructionSheet, '填表说明');
    XLSXRuntime.utils.book_append_sheet(workbook, dictionarySheet, '字段字典');
    return workbook;
}

function escapeCsvCell(value) {
    const text = String(value ?? '');
    if (/[",\r\n]/.test(text)) {
        return `"${text.replace(/"/g, '""')}"`;
    }
    return text;
}

function neutralizeSpreadsheetTextCell(value) {
    const text = String(value ?? '');
    return /^[=+\-@]/.test(text) ? `'${text}` : text;
}

function parseCSV(text, sourceSheet = 'CSV') {
    const sheetRows = SharedFinanceCore.parseRfc4180Csv(text, {
        maxBytes: 10 * 1024 * 1024,
        maxRows: 20_002,
        maxColumns: 200,
        maxCellCharacters: 100_000
    });
    if (sheetRows.length < 2) throw new Error('CSV 文件至少需要标题行和一行数据');
    return sheetRowsToObjects(sheetRows, sourceSheet);
}

function sheetRowsToObjects(sheetRows, sourceSheet = '工作表') {
    const rows = Array.isArray(sheetRows) ? sheetRows : [];
    const headerIndex = findTemplateHeaderRowIndex(rows);
    const headerRow = rows[headerIndex] || [];
    const headers = headerRow.map(cell => String(cell ?? '').trim());
    const metricRolesByHeader = getMetricRolesForHeaderRow(rows, headerIndex, headers);
    const duplicates = [...new Set(headers.filter((header, index) => header && headers.indexOf(header) !== index))];
    if (duplicates.length > 0) {
        throw new Error(`存在同名列「${duplicates.join('、')}」，请改成不同的列名后重新上传`);
    }

    const objects = rows.slice(headerIndex + 1)
        .map((row, rowOffset) => {
            const item = {};
            headers.forEach((header, index) => {
                if (!header) return;
                item[header] = Array.isArray(row) && index < row.length ? row[index] : '';
            });
            Object.defineProperty(item, '__sourceLocation', {
                value: { sheet: sourceSheet, row: headerIndex + rowOffset + 2 },
                enumerable: false
            });
            return item;
        })
        .filter(row => Object.values(row).some(value => String(value ?? '').trim() !== ''));

    Object.defineProperty(objects, '__metricRolesByHeader', {
        value: metricRolesByHeader,
        enumerable: false,
        configurable: true
    });
    return objects;
}

function findTemplateHeaderRowIndex(rows) {
    const fallbackIndex = rows.findIndex(row => Array.isArray(row) && row.some(cell => String(cell ?? '').trim()));

    for (let index = 0; index < rows.length; index++) {
        const row = Array.isArray(rows[index]) ? rows[index] : [];
        const cells = row.map(cell => String(cell ?? '').trim()).filter(Boolean);
        if (cells.length === 0) continue;
        if (cells.length === 1 && cells[0] === TEMPLATE_HEADER_NOTE) continue;
        if (isMetricRoleRow(row)) continue;

        const headers = row.map(cell => String(cell ?? '').trim());
        const metricRolesByHeader = getMetricRolesForHeaderRow(rows, index, headers);
        const sampleRows = rows.slice(index + 1, index + 41).map(dataRow => Object.fromEntries(
            headers.map((header, columnIndex) => [header, dataRow?.[columnIndex] ?? '']).filter(([header]) => header)
        ));
        const schema = analyzeUploadHeaders(cells, metricRolesByHeader, sampleRows);
        if (schema.hasMonth && schema.hasSalesVolume && schema.metricColumns.length > 0 && schema.dimCols.length > 0) {
            return index;
        }
    }

    return fallbackIndex >= 0 ? fallbackIndex : 0;
}

function getMetricRolesForHeaderRow(rows, headerIndex, headers) {
    const roleRow = findMetricRoleRowBeforeHeader(rows, headerIndex);
    if (!roleRow) return {};
    return buildMetricRolesByHeader(headers, roleRow);
}

function findMetricRoleRowBeforeHeader(rows, headerIndex) {
    for (let index = headerIndex - 1; index >= 0; index--) {
        const row = Array.isArray(rows[index]) ? rows[index] : [];
        if (!row.some(cell => String(cell ?? '').trim())) continue;
        return isMetricRoleRow(row) ? row : null;
    }
    return null;
}

function buildMetricRolesByHeader(headers, roleRow) {
    const roles = {};
    headers.forEach((header, index) => {
        const normalizedRole = normalizeMetricRole(roleRow?.[index]);
        if (header && normalizedRole) roles[header] = normalizedRole;
    });
    return roles;
}

function isMetricRoleRow(row) {
    if (!Array.isArray(row)) return false;
    const firstCell = normalizeHeaderAlias(row[0]);
    if (firstCell === normalizeHeaderAlias('指标角色') || firstCell === 'metricrole') return true;
    return row.some(cell => Boolean(normalizeMetricRole(cell)));
}

function normalizeMetricRole(value) {
    const normalized = normalizeHeaderAlias(value);
    if (!normalized) return '';
    if (['分母', 'denominator', 'denom', 'base', '基数'].includes(normalized)) return 'denominator';
    if (['分子', 'numerator', 'metric', 'value', '指标', '金额'].includes(normalized)) return 'numerator';
    return '';
}

function parseMetricRoleDictionary(sheetRows) {
    const rows = Array.isArray(sheetRows) ? sheetRows : [];
    const headerIndex = rows.findIndex(row => {
        const normalized = (Array.isArray(row) ? row : []).map(normalizeHeaderAlias);
        return normalized.includes(normalizeHeaderAlias('字段')) && normalized.includes(normalizeHeaderAlias('指标角色'));
    });
    if (headerIndex < 0) return {};

    const headers = rows[headerIndex].map(cell => String(cell ?? '').trim());
    const fieldIndex = headers.findIndex(header => normalizeHeaderAlias(header) === normalizeHeaderAlias('字段'));
    const roleIndex = headers.findIndex(header => normalizeHeaderAlias(header) === normalizeHeaderAlias('指标角色'));
    return rows.slice(headerIndex + 1).reduce((roles, row) => {
        const field = String(row?.[fieldIndex] ?? '').trim();
        const role = normalizeMetricRole(row?.[roleIndex]);
        if (field && role) roles[field] = role;
        return roles;
    }, {});
}

function mergeMetricRoles(rows, roles) {
    const merged = { ...(rows?.__metricRolesByHeader || {}), ...(roles || {}) };
    Object.defineProperty(rows, '__metricRolesByHeader', {
        value: merged,
        enumerable: false,
        configurable: true
    });
    return rows;
}

function normalizeUploadedRows(inputRows, fieldRoleOverrides = {}) {
    const sourceHeaders = Object.keys(inputRows[0] || {})
        .map(header => String(header).trim())
        .filter(Boolean);
    const metricRolesByHeader = inputRows?.__metricRolesByHeader || {};
    const schema = analyzeUploadHeaders(sourceHeaders, metricRolesByHeader, inputRows, fieldRoleOverrides);

    const normalizedRows = inputRows.map((row) => {
        const normalizedRow = {};
        sourceHeaders.forEach((sourceHeader) => {
            const normalizedKey = schema.columnKeyBySource[sourceHeader];
            if (normalizedKey) normalizedRow[normalizedKey] = row[sourceHeader];
        });
        const firstMetric = schema.metricColumns[0];
        if (firstMetric) normalizedRow['Total Margin'] = normalizedRow[firstMetric.key];
        if (row?.__sourceLocation) {
            Object.defineProperty(normalizedRow, '__sourceLocation', {
                value: row.__sourceLocation,
                enumerable: false
            });
        }
        return normalizedRow;
    });

    const missingCols = [];
    if (!schema.hasMonth) missingCols.push('月份');
    if (!schema.hasSalesVolume) missingCols.push('分母/销量');
    if (schema.metricColumns.length === 0) missingCols.push('指标列');

    return {
        rows: normalizedRows,
        dimCols: schema.dimCols,
        dimNames: schema.dimNames,
        metricColumns: schema.metricColumns,
        denominatorLabel: schema.denominatorLabel,
        ambiguousColumns: schema.ambiguousColumns,
        ignoredRateColumns: schema.ignoredRateColumns,
        columnKeyBySource: schema.columnKeyBySource,
        missingCols,
        sourceHeaders
    };
}

function analyzeUploadHeaders(sourceHeaders, metricRolesByHeader = {}, sampleRows = [], fieldRoleOverrides = {}) {
    const columnMapping = buildColumnMapping();
    const columnKeyBySource = {};
    const dimCols = [];
    const dimNames = {};
    const metricColumns = [];
    const ambiguousColumns = [];
    const hasExplicitDenominator = sourceHeaders.some(sourceHeader => (
        getMetricRoleForHeader(sourceHeader, metricRolesByHeader) === 'denominator'
    ));
    const ignoredRateColumns = [];
    // 有多个候选列时按别名顺序取一个，避免后一列覆盖前一列
    const monthHeader = pickHeaderByAliases(sourceHeaders, MONTH_ALIASES);
    const volumeHeader = pickHeaderByAliases(sourceHeaders, VOLUME_ALIASES);
    let denominatorHeader = '销量';
    let hasMonth = false;
    let hasSalesVolume = false;

    sourceHeaders.forEach((sourceHeader) => {
        const metricRole = getMetricRoleForHeader(sourceHeader, metricRolesByHeader);
        if (sourceHeader === monthHeader) {
            columnKeyBySource[sourceHeader] = 'Month';
            hasMonth = true;
            return;
        }
        if (metricRole === 'denominator' || (!hasExplicitDenominator && metricRole !== 'numerator' && sourceHeader === volumeHeader)) {
            columnKeyBySource[sourceHeader] = 'Sales Volume';
            denominatorHeader = sourceHeader;
            hasSalesVolume = true;
        }
    });

    sourceHeaders.forEach((sourceHeader) => {
        if (columnKeyBySource[sourceHeader]) return;
        const override = fieldRoleOverrides[sourceHeader];
        if (!override && isNonAnalysisDimensionHeader(sourceHeader)) return;

        const mappedColumn = getMappedColumnName(sourceHeader, columnMapping);
        if (mappedColumn === 'Month' && !override) return;
        const metricRole = getMetricRoleForHeader(sourceHeader, metricRolesByHeader);
        const populatedValues = (sampleRows || []).map(row => row?.[sourceHeader]).filter(value => (
            value !== null && value !== undefined && String(value).trim() !== ''
        ));
        const numericRate = populatedValues.length
            ? populatedValues.filter(value => SharedFinanceCore.parseFinanceNumber(value).status === 'valid').length / populatedValues.length
            : 0;
        const legacyDim = getLegacyDimensionKey(sourceHeader);
        const knownDimension = Boolean(legacyDim) || isKnownMarginDimensionHeader(sourceHeader);
        // “费用项”“利润中心”这类名称带金额字眼，但内容是文字或名称以分类词结尾，应作为维度
        const looksCategorical = isCategoricalHeader(sourceHeader)
            || (populatedValues.length > 0 && numericRate < 0.5 && !isPlainAmountHeader(sourceHeader));
        const inferredMetric = metricRole === 'numerator'
            || mappedColumn === 'Total Margin'
            || (!looksCategorical && isKnownMarginMetricHeader(sourceHeader))
            || (!looksCategorical && !knownDimension && numericRate >= 0.8);

        if (override === 'ignore') return;
        const perUnit = isPerUnitHeader(sourceHeader) && mappedColumn !== 'Total Margin';
        const canExpandPerUnit = perUnit && denominatorHeader === volumeHeader;
        if (!override && inferredMetric && (isRateHeader(sourceHeader) || (perUnit && !canExpandPerUnit))) {
            ignoredRateColumns.push(sourceHeader);
            return;
        }
        if (override === 'metric' || (!override && inferredMetric)) {
            const metricKey = `Metric_${metricColumns.length + 1}`;
            const metricType = deriveMetricTypeFromHeader(sourceHeader);
            metricColumns.push({
                key: metricKey,
                sourceHeader,
                metricType,
                denominatorLabel: denominatorHeader,
                ...(canExpandPerUnit ? { perUnit: true } : {})
            });
            columnKeyBySource[sourceHeader] = metricKey;
            return;
        }

        if (mappedColumn === 'Sales Volume') return;
        if (!override && populatedValues.length === 0 && !knownDimension) {
            ambiguousColumns.push(sourceHeader);
            return;
        }

        const dimKey = legacyDim && !dimCols.includes(legacyDim)
            ? legacyDim
            : getNextDimensionKey(dimCols);
        if (!dimKey) return;

        columnKeyBySource[sourceHeader] = dimKey;
        dimCols.push(dimKey);
        dimNames[dimKey] = legacyDim
            ? (DEFAULT_DIMENSION_NAMES[dimKey] || sourceHeader)
            : sourceHeader;
    });

    // 总额和单车值同时上传时只用总额，避免出现两个同名指标
    const usableMetrics = metricColumns.filter(metric => !metric.perUnit || !metricColumns.some(other => (
        !other.perUnit && stripPerUnitPrefix(metric.sourceHeader) === other.metricType
    )));
    metricColumns.filter(metric => !usableMetrics.includes(metric)).forEach((metric) => {
        delete columnKeyBySource[metric.sourceHeader];
        ignoredRateColumns.push(metric.sourceHeader);
    });

    return {
        columnKeyBySource,
        dimCols,
        dimNames,
        metricColumns: usableMetrics,
        ignoredRateColumns,
        ambiguousColumns,
        hasMonth,
        hasSalesVolume,
        denominatorLabel: denominatorHeader
    };
}

function pickHeaderByAliases(sourceHeaders, aliases) {
    for (const alias of aliases) {
        const match = sourceHeaders.find(header => normalizeHeaderAlias(header) === normalizeHeaderAlias(alias));
        if (match) return match;
    }
    return '';
}

function stripHeaderUnit(sourceHeader) {
    return normalizeHeaderAlias(sourceHeader).replace(/[（(][^）)]*[）)]$/u, '');
}

function isCategoricalHeader(sourceHeader) {
    return /(中心|类型|类别|分类|项|项目|科目|编码|代码|编号|名称|等级|级别|年份|年度|季度|区间|价格带|type|category|code|id|name|center)$/i.test(stripHeaderUnit(sourceHeader));
}

function isPlainAmountHeader(sourceHeader) {
    return /^(销量|数量|净?收入|营业收入|成本|费用|边际|毛利|净?利润|金额)(总?额|金额|合计)?$/u.test(stripHeaderUnit(sourceHeader));
}

function isRateHeader(sourceHeader) {
    const header = stripHeaderUnit(sourceHeader);
    return /(率|占比|比例|比重|[%％]|ratio|nps|评分|满意度|score)$/i.test(header) || /[\s_-]rate$/i.test(String(sourceHeader).trim());
}

function isPerUnitHeader(sourceHeader) {
    return /^单(车|台|辆|件|位)|单价$|均价$|^平均|perunit$/i.test(stripHeaderUnit(sourceHeader));
}

function stripPerUnitPrefix(sourceHeader) {
    return deriveMetricTypeFromHeader(String(sourceHeader).trim().replace(/^单(车|台|辆|件|位)/u, ''));
}

// 已经是单车值的列先乘回销量，后面才能按“总额 / 总销量”正确加权
function expandPerUnitMetrics(rows, metricColumns) {
    const perUnitKeys = (metricColumns || []).filter(metric => metric.perUnit).map(metric => metric.key);
    if (perUnitKeys.length === 0) return rows;
    return rows.map((row) => {
        const next = { ...row };
        perUnitKeys.forEach((key) => { next[key] = row[key] * row['Sales Volume']; });
        return next;
    });
}

function isKnownMarginDimensionHeader(sourceHeader) {
    return /大区|区域|国家|城市|省份|品牌|市场|渠道|客户|经销商|门店|车型|车系|产品|品类|业务单元|经营模式|燃油|能源|部门|组织|项目|供应商|场景|口径|版本|编码|代码|编号|region|country|city|brand|market|channel|customer|dealer|store|model|product|category|segment|businessunit|department|project|vendor|scenario|code|id/i.test(normalizeHeaderAlias(sourceHeader));
}

function isKnownMarginMetricHeader(sourceHeader) {
    return /销量|数量|收入|成本|费用|边际|毛利|利润|金额|库存|率|占比|比例|单价|均价|平均|nps|score|gmv|revenue|sales|cost|expense|margin|profit|amount|inventory|rate|ratio|average|price/i.test(String(sourceHeader));
}

function getMetricRoleForHeader(sourceHeader, metricRolesByHeader = {}) {
    const exactRole = normalizeMetricRole(metricRolesByHeader[sourceHeader]);
    if (exactRole) return exactRole;
    const normalizedSource = normalizeHeaderAlias(sourceHeader);
    const matchedHeader = Object.keys(metricRolesByHeader || {}).find(header => normalizeHeaderAlias(header) === normalizedSource);
    return normalizeMetricRole(matchedHeader ? metricRolesByHeader[matchedHeader] : '');
}

function isNonAnalysisDimensionHeader(sourceHeader) {
    const normalized = normalizeHeaderAlias(sourceHeader);
    return NON_ANALYSIS_DIMENSION_HEADERS.some(header => normalizeHeaderAlias(header) === normalized);
}

function deriveMetricTypeFromHeader(sourceHeader) {
    const header = String(sourceHeader == null ? '' : sourceHeader).trim();
    const normalized = normalizeHeaderAlias(header);
    if (!header) return '边际';
    if ([
        '指标总额', '指标金额', '指标总量', '单车指标总额',
        'totalmargin', 'totalmetric', 'metrictotal'
    ].map(normalizeHeaderAlias).includes(normalized)) {
        return '边际';
    }
    return header
        .replace(/总额$/u, '')
        .replace(/金额$/u, '')
        .replace(/总量$/u, '')
        .trim() || '边际';
}

function applySelectedMetricToRows(rows, metricKey) {
    return (rows || []).map((row) => ({
        ...row,
        'Total Margin': cleanNumeric(row?.[metricKey])
    }));
}

function buildColumnMapping() {
    const map = {};
    addColumnAliases(map, 'Month', MONTH_ALIASES);
    addColumnAliases(map, 'Sales Volume', VOLUME_ALIASES);
    addColumnAliases(map, 'Total Margin', [
        '边际总额', '指标总额', '指标金额', '指标总量', '单车指标总额',
        '净收入总额', '收入总额',
        'total margin', 'totalmargin', 'Total Margin', 'TotalMargin', 'total_margin',
        'total metric', 'totalmetric', 'Total Metric', 'TotalMetric', 'total_metric',
        'metric total', 'metrictotal', 'Metric Total', 'MetricTotal', 'metric_total'
    ]);
    return map;
}

function addColumnAliases(map, targetColumn, aliases) {
    aliases.forEach((alias) => {
        map[alias] = targetColumn;
        map[normalizeHeaderAlias(alias)] = targetColumn;
    });
}

function getMappedColumnName(sourceHeader, columnMapping) {
    return columnMapping[sourceHeader] || columnMapping[normalizeHeaderAlias(sourceHeader)] || null;
}

function normalizeHeaderAlias(header) {
    return String(header || '').trim().toLowerCase().replace(/[\s_-]+/g, '');
}

function getLegacyDimensionKey(sourceHeader) {
    const normalized = String(sourceHeader || '').trim().toLowerCase().replace(/[\s-]+/g, '_');
    const match = normalized.match(/^dim_?([a-z])$/);
    if (!match) return null;
    const dimKey = `Dim_${match[1].toUpperCase()}`;
    return ALL_DIMENSIONS.includes(dimKey) ? dimKey : null;
}

function getNextDimensionKey(usedDims) {
    return ALL_DIMENSIONS.find(dim => !usedDims.includes(dim)) || null;
}

function cleanNumeric(val) {
    const parsed = SharedFinanceCore.parseFinanceNumber(val);
    return parsed.status === 'valid' ? parsed.value : 0;
}

function cleanText(val) {
    if (val == null) return '';
    const text = String(val).trim();
    return ['', 'nan', 'NaN', 'None', 'null', 'undefined'].includes(text) ? '' : text;
}

function selectDefaultComparisonPeriods(periodValues) {
    const periodsByKey = new Map();
    (periodValues || []).forEach((value) => {
        const period = SharedFinanceCore.normalizeFinancePeriod(value);
        if (period) periodsByKey.set(period.key, period);
    });
    const months = Array.from(periodsByKey.values())
        .sort((left, right) => left.sort - right.sort)
        .map((period) => period.key);

    // 当期默认取最近的实际；基期优先取上一期实际，没有时取同月的预算、目标等口径
    const isActual = key => !key.includes('__') || key.endsWith('__actual');
    const actuals = months.filter(isActual);
    const currMonth = actuals[actuals.length - 1] || months[months.length - 1] || null;
    const others = months.filter(key => key !== currMonth);
    const sameMonth = others.filter(key => key.split('__')[0] === String(currMonth).split('__')[0]);
    const previousActuals = actuals.filter(key => key !== currMonth && !sameMonth.includes(key));
    const baseMonth = (isActual(String(currMonth)) && (previousActuals[previousActuals.length - 1] || sameMonth[0]))
        || others[others.length - 1]
        || currMonth;
    return { months, baseMonth, currMonth };
}

function formatPeriodLabel(key) {
    const [period, qualifier] = String(key ?? '').split('__');
    const label = /^M\d{2}$/.test(period) ? `${Number(period.slice(1))}月` : period;
    const names = { actual: '实际', target: '目标', budget: '预算', forecast: '预测', plan: '计划' };
    return qualifier ? `${label} ${names[qualifier] || qualifier}` : label;
}

function validateMarginNumericRows(rows, metricColumns, dimCols, source = {}) {
    const issues = [];
    const firstDataRow = Number.isInteger(source.firstDataRow) ? source.firstDataRow : 2;
    const normalizedRows = (rows || []).map((row, rowIndex) => {
        const normalized = { ...row };
        const sourceLocation = row?.__sourceLocation || {
            sheet: source.sheet || '工作表',
            row: firstDataRow + rowIndex
        };
        const requiredColumns = [
            { key: 'Sales Volume', label: source.denominatorLabel || '销量' },
            ...(metricColumns || []).map((metric) => ({ key: metric.key, label: metric.sourceHeader || metric.metricType || metric.key }))
        ];

        const period = SharedFinanceCore.normalizeFinancePeriod(row?.Month);
        if (period) {
            normalized.Month = period.key;
        } else {
            issues.push({
                status: cleanText(row?.Month) ? 'invalid' : 'blank',
                reason: 'invalid_period',
                sheet: sourceLocation.sheet,
                row: sourceLocation.row,
                column: '月份',
                raw: row?.Month
            });
        }

        requiredColumns.forEach((column) => {
            const parsed = SharedFinanceCore.parseFinanceNumber(row?.[column.key]);
            if (parsed.status === 'valid') {
                normalized[column.key] = parsed.value;
                return;
            }
            if (column.key === 'Sales Volume' && parsed.status === 'blank') {
                normalized[column.key] = 0;
                return;
            }
            issues.push({
                status: parsed.status,
                reason: parsed.reason || 'required_blank',
                sheet: sourceLocation.sheet,
                row: sourceLocation.row,
                column: column.label,
                raw: parsed.raw
            });
        });

        (dimCols || []).forEach((dimension) => {
            const dimensionValue = cleanText(row?.[dimension]);
            normalized[dimension] = dimensionValue;
            if (dimensionValue) return;
            issues.push({
                status: 'blank',
                reason: 'required_dimension',
                sheet: sourceLocation.sheet,
                row: sourceLocation.row,
                column: source.dimNames?.[dimension] || dimension,
                raw: row?.[dimension]
            });
        });
        return normalized;
    });

    return { rows: normalizedRows, issues };
}

function formatMarginDataIssues(issues) {
    const preview = (issues || []).slice(0, 6).map((issue) => {
        const reason = issue.status === 'blank'
            ? '为空'
            : (issue.reason === 'invalid_period' ? '格式无法识别' : '无法识别为数字');
        return `• ${issue.sheet} · 第 ${issue.row} 行 · 「${issue.column}」${reason}`;
    });
    const remainder = Math.max(0, (issues || []).length - preview.length);
    return [
        `共发现 ${issues.length} 个需要修改的单元格。`,
        '',
        ...preview,
        ...(remainder ? [`• 另有 ${remainder} 个问题未在此展开`] : []),
        '',
        '维度字段必须填写完整；销量、收入、成本、边际等数值可以填写 0。'
    ].join('\n');
}

function generateDemoData() {
    return OperatingDetailTemplates.getOperatingDetailTemplateRowsForModel('margin-analysis');
}

function normalizeMetricSetting(value, fallback) {
    return String(value == null ? '' : value).trim() || fallback;
}

function normalizeMetricDisplayFormat(value) {
    return value === METRIC_DISPLAY_PERCENT ? METRIC_DISPLAY_PERCENT : METRIC_DISPLAY_NUMBER;
}

function buildUnitMetricLabel(unitName = '车', metricType = '边际') {
    const safeMetricType = normalizeMetricSetting(metricType, '边际');
    if (safeMetricType.startsWith('单')) return safeMetricType;
    return `单${normalizeMetricSetting(unitName, '车')}${safeMetricType}`;
}

function buildRatioMetricLabel(metricType, denominatorLabel) {
    const safeMetricType = normalizeMetricSetting(metricType, '指标');
    const safeDenominator = normalizeMetricSetting(denominatorLabel, '分母');
    return `${safeMetricType}/${safeDenominator}`;
}

function buildMetricDisplayLabel(metricType = '边际', unitName = '车', denominatorLabel = '销量', displayFormat = METRIC_DISPLAY_NUMBER) {
    if (normalizeMetricDisplayFormat(displayFormat) === METRIC_DISPLAY_PERCENT) {
        return buildRatioMetricLabel(metricType, denominatorLabel);
    }
    return buildUnitMetricLabel(unitName, metricType);
}

function normalizeAttributionMethod(value) {
    return value === ATTRIBUTION_METHOD_BOTTOM_UP ? ATTRIBUTION_METHOD_BOTTOM_UP : ATTRIBUTION_METHOD_LAYERED;
}

function calculateGlobalMetrics(data, month) {
    const monthData = data.filter(r => r['Month'] === month);
    const totalVol = monthData.reduce((s, r) => s + r['Sales Volume'], 0);
    const totalMargin = monthData.reduce((s, r) => s + r['Total Margin'], 0);
    if (totalVol === 0) {
        return { totalVol, totalMargin, avgMargin: null, status: 'undefined_zero_volume' };
    }
    return { totalVol, totalMargin, avgMargin: totalMargin / totalVol };
}

function createPVMBucket() {
    return {
        vol: 0,
        margin: 0
    };
}

function addRowToPVMBucket(bucket, row) {
    const volume = Number(row['Sales Volume']) || 0;
    const margin = Number(row['Total Margin']) || 0;

    bucket.vol += volume;
    bucket.margin += margin;
}

function splitPVMEffects(baseData, currData, totalVolCurr, totalVolBase, avgMarginBase) {
    const average = Number.isFinite(avgMarginBase) ? avgMarginBase : 0;
    const weightBase = totalVolBase ? baseData.vol / totalVolBase : 0;
    const weightCurr = totalVolCurr ? currData.vol / totalVolCurr : 0;
    const unitBase = baseData.vol !== 0 ? baseData.margin / baseData.vol : 0;
    const unitCurr = currData.vol !== 0 ? currData.margin / currData.vol : 0;
    const spreadBase = totalVolBase ? baseData.margin / totalVolBase : 0;
    const spreadCurr = totalVolCurr ? currData.margin / totalVolCurr : 0;

    let mix = 0;
    let rate = 0;
    if (baseData.vol !== 0 && currData.vol !== 0) {
        mix = (weightCurr - weightBase) * (unitBase - average);
        rate = weightCurr * (unitCurr - unitBase);
    } else {
        if (currData.vol !== 0) mix += weightCurr * (unitCurr - average);
        else rate += spreadCurr;
        if (baseData.vol !== 0) mix -= weightBase * (unitBase - average);
        else rate -= spreadBase;
    }

    return {
        Vol_Base: baseData.vol,
        Vol_Curr: currData.vol,
        Total_Margin_Base: baseData.margin,
        Total_Margin_Curr: currData.margin,
        Margin_Unit_Base: unitBase,
        Margin_Unit_Curr: unitCurr,
        Mix_Effect: mix,
        Rate_Effect: rate,
        Total_Contribution: mix + rate
    };
}

function calculateDimensionPVMEffects(data, baseMonth, currMonth, groupDim, totalVolCurr, totalVolBase, avgMarginBase) {
    const baseAgg = new Map();
    const currAgg = new Map();

    function getDimValue(row) {
        return String(row[groupDim] ?? '');
    }

    data.forEach(row => {
        const key = getDimValue(row);
        if (row['Month'] === baseMonth) {
            if (!baseAgg.has(key)) baseAgg.set(key, createPVMBucket());
            addRowToPVMBucket(baseAgg.get(key), row);
        }
        if (row['Month'] === currMonth) {
            if (!currAgg.has(key)) currAgg.set(key, createPVMBucket());
            addRowToPVMBucket(currAgg.get(key), row);
        }
    });

    const allKeys = new Set([...baseAgg.keys(), ...currAgg.keys()]);

    return [...allKeys].map(key => ({
        [groupDim]: key,
        ...splitPVMEffects(
            baseAgg.get(key) || createPVMBucket(),
            currAgg.get(key) || createPVMBucket(),
            totalVolCurr, totalVolBase, avgMarginBase
        )
    }));
}

function normalizeBottomUpLeafDims(groupDim, leafDims) {
    const dims = Array.isArray(leafDims) ? leafDims.filter(Boolean) : [];
    const withGroupDim = dims.includes(groupDim) ? dims : [groupDim, ...dims];
    return [...new Set(withGroupDim)];
}

function getBottomUpLeafKey(row, leafDims) {
    return JSON.stringify(leafDims.map(dim => String(row?.[dim] ?? '')));
}

function createBottomUpLeafBucket(groupValue) {
    return {
        groupValue,
        base: createPVMBucket(),
        curr: createPVMBucket()
    };
}

function createBottomUpDisplayBucket(groupDim, groupValue) {
    return {
        [groupDim]: groupValue,
        Vol_Base: 0,
        Vol_Curr: 0,
        Total_Margin_Base: 0,
        Total_Margin_Curr: 0,
        Margin_Unit_Base: 0,
        Margin_Unit_Curr: 0,
        Mix_Effect: 0,
        Rate_Effect: 0,
        Total_Contribution: 0
    };
}

function calculateLeafPVMRow(leaf, groupDim, totalVolCurr, totalVolBase, avgMarginBase) {
    return {
        [groupDim]: leaf.groupValue,
        ...splitPVMEffects(
            leaf.base || createPVMBucket(),
            leaf.curr || createPVMBucket(),
            totalVolCurr, totalVolBase, avgMarginBase
        )
    };
}

function addLeafPVMRowToDisplayBucket(bucket, leafRow) {
    bucket.Vol_Base += leafRow.Vol_Base || 0;
    bucket.Vol_Curr += leafRow.Vol_Curr || 0;
    bucket.Total_Margin_Base += leafRow.Total_Margin_Base || 0;
    bucket.Total_Margin_Curr += leafRow.Total_Margin_Curr || 0;
    bucket.Mix_Effect += leafRow.Mix_Effect || 0;
    bucket.Rate_Effect += leafRow.Rate_Effect || 0;
    bucket.Total_Contribution += leafRow.Total_Contribution || 0;
}

function finalizeBottomUpDisplayBucket(bucket) {
    bucket.Margin_Unit_Base = bucket.Vol_Base !== 0 ? bucket.Total_Margin_Base / bucket.Vol_Base : 0;
    bucket.Margin_Unit_Curr = bucket.Vol_Curr !== 0 ? bucket.Total_Margin_Curr / bucket.Vol_Curr : 0;
    return bucket;
}

function calculateBottomUpPVMEffects(data, baseMonth, currMonth, groupDim, leafDims, totalVolCurr, totalVolBase, avgMarginBase) {
    const normalizedLeafDims = normalizeBottomUpLeafDims(groupDim, leafDims);
    const leafAgg = {};

    (data || []).forEach(row => {
        if (row['Month'] !== baseMonth && row['Month'] !== currMonth) return;
        const key = getBottomUpLeafKey(row, normalizedLeafDims);
        const groupValue = row[groupDim] || '';
        if (!leafAgg[key]) leafAgg[key] = createBottomUpLeafBucket(groupValue);
        if (row['Month'] === baseMonth) addRowToPVMBucket(leafAgg[key].base, row);
        if (row['Month'] === currMonth) addRowToPVMBucket(leafAgg[key].curr, row);
    });

    const displayAgg = {};
    Object.values(leafAgg).forEach(leaf => {
        const leafRow = calculateLeafPVMRow(leaf, groupDim, totalVolCurr, totalVolBase, avgMarginBase);
        const groupValue = leafRow[groupDim] || '';
        if (!displayAgg[groupValue]) displayAgg[groupValue] = createBottomUpDisplayBucket(groupDim, groupValue);
        addLeafPVMRowToDisplayBucket(displayAgg[groupValue], leafRow);
    });

    return Object.values(displayAgg).map(finalizeBottomUpDisplayBucket);
}

function calculateAttributionEffects(data, baseMonth, currMonth, groupDim, totalVolCurr, totalVolBase, avgMarginBase, attributionMethod = ATTRIBUTION_METHOD_LAYERED, leafDims = [groupDim]) {
    if (normalizeAttributionMethod(attributionMethod) === ATTRIBUTION_METHOD_BOTTOM_UP) {
        return calculateBottomUpPVMEffects(
            data,
            baseMonth,
            currMonth,
            groupDim,
            leafDims,
            totalVolCurr,
            totalVolBase,
            avgMarginBase
        );
    }

    return calculateDimensionPVMEffects(
        data,
        baseMonth,
        currMonth,
        groupDim,
        totalVolCurr,
        totalVolBase,
        avgMarginBase
    );
}

function formatMetricValue(num, format = METRIC_DISPLAY_NUMBER) {
    if (normalizeMetricDisplayFormat(format) === METRIC_DISPLAY_PERCENT) {
        return formatPercentRatio(num);
    }
    return formatMetricNumber(num);
}

function formatSignedMetricValue(num, format = METRIC_DISPLAY_NUMBER) {
    if (num == null || isNaN(num)) return '-';
    if (normalizeMetricDisplayFormat(format) === METRIC_DISPLAY_PERCENT) {
        const value = Math.abs(Number(num)) < 1e-12 ? 0 : Number(num);
        const sign = value >= 0 ? '+' : '';
        return sign + formatPercentRatio(value);
    }
    return formatSignedMetricNumber(num);
}

function formatContributionLabel(num, format = METRIC_DISPLAY_NUMBER) {
    const value = Number(num) || 0;
    if (Math.abs(value) < 1e-12) return '0';
    const formatted = formatSignedMetricValue(value, format);
    // Tiny contributions that round to zero read better as "≈0" than as a signed "+0".
    return /^[+-]?0(?:\.0+)?%?$/.test(formatted) ? '≈0' : formatted;
}

function formatPercentRatio(num) {
    if (num == null || isNaN(num)) return '-';
    const value = Math.abs(Number(num)) < 1e-12 ? 0 : Number(num);
    return (value * 100).toLocaleString('en-US', {
        minimumFractionDigits: 1,
        maximumFractionDigits: 1
    }) + '%';
}

function getMetricPrecision(num) {
    const abs = Math.abs(Number(num) || 0);
    if (abs >= 100) return 0;
    if (abs >= 10) return 1;
    if (abs >= 1) return 2;
    return 3;
}

function formatMetricNumber(num) {
    if (num == null || isNaN(num)) return '-';
    const value = Math.abs(Number(num)) < 1e-12 ? 0 : Number(num);
    return value.toLocaleString('en-US', {
        minimumFractionDigits: 0,
        maximumFractionDigits: getMetricPrecision(value)
    });
}

function formatSignedMetricNumber(num) {
    if (num == null || isNaN(num)) return '-';
    const value = Math.abs(Number(num)) < 1e-12 ? 0 : Number(num);
    const sign = value >= 0 ? '+' : '';
    return sign + formatMetricNumber(value);
}

// 分母是金额（如净收入）时，结果是比率，默认按百分比显示
function isRatioDenominator(label) {
    return /收入|售价|成本|费用|金额|营业额|销售额/.test(String(label ?? ''));
}

function buildCsvTemplate() {
    return [TEMPLATE_HEADERS, ...getTemplateRows().map(row => TEMPLATE_HEADERS.map(header => row[header] ?? ''))]
        .map(row => row.map(escapeCsvCell).join(','))
        .join('\r\n');
}

// Excel 取第一张表；有“字段字典”时按它确定分母和分子
function parseWorkbook(XLSXRuntime, bytes) {
    const workbook = XLSXRuntime.read(bytes, { type: 'array' });
    const toRows = name => XLSXRuntime.utils.sheet_to_json(workbook.Sheets[name], { header: 1, defval: '', blankrows: false });
    const firstSheet = workbook.SheetNames[0];
    const rows = sheetRowsToObjects(toRows(firstSheet), firstSheet);
    const dictionary = workbook.SheetNames.find(name => normalizeHeaderAlias(name) === normalizeHeaderAlias('字段字典'));
    return dictionary ? mergeMetricRoles(rows, parseMetricRoleDictionary(toRows(dictionary))) : rows;
}

/**
 * 当前画面要的全部数字。
 * path 是已经点进去的项目；view 为 self 时看它自身的变动，impact 时看它对基准的影响。
 * anchor 是基准保留 path 的前几层，0 表示整体。
 */
function analyze(rows, { metric, base, curr, dim, dims, path = [], view = 'self', anchor = 0, mode = ATTRIBUTION_METHOD_LAYERED, hidden = {} }) {
    const all = applySelectedMetricToRows(rows, metric).filter(row => dims.every(key => !hidden[key]?.has(row[key])));
    const within = depth => all.filter(row => path.slice(0, depth).every(step => row[step.dim] === step.value));
    const totals = data => ({ base: calculateGlobalMetrics(data, base), curr: calculateGlobalMetrics(data, curr) });
    const own = within(path.length);
    const self = totals(own);
    const noBase = self.base.avgMargin === null;
    const noCurr = self.curr.avgMargin === null;
    const missing = noBase && noCurr ? '两期都没有' : noBase ? '基期没有' : noCurr ? '当期没有' : '';
    const impact = path.length > 0 && (view === 'impact' || Boolean(missing));
    const depth = Math.max(0, Math.min(anchor, path.length - 1));
    const ref = impact ? totals(within(depth)) : self;
    const ok = ref.base.avgMargin !== null && ref.curr.avgMargin !== null;
    const items = !ok ? [] : calculateAttributionEffects(
        own, base, curr, dim, ref.curr.totalVol, ref.base.totalVol, ref.base.avgMargin, mode, dims
    ).map(row => ({
        ...row,
        name: row[dim],
        shareBase: row.Vol_Base / ref.base.totalVol,
        shareCurr: row.Vol_Curr / ref.curr.totalVol
    })).sort((a, b) => Math.abs(b.Total_Contribution) - Math.abs(a.Total_Contribution));
    const sum = key => items.reduce((total, row) => total + row[key], 0);
    return { self, ref, impact, depth, missing, ok, items, mix: sum('Mix_Effect'), rate: sum('Rate_Effect'), total: sum('Total_Contribution') };
}

const MarginEngine = {
    analyze,
    parseWorkbook,
    parseCSV,
    decodeCsvText,
    buildCsvTemplate,
    buildXlsxTemplateWorkbook,
    generateDemoData,
    getTemplateRows,
    sheetRowsToObjects,
    parseMetricRoleDictionary,
    TEMPLATE_HEADERS,
    TEMPLATE_ROLE_ROW,
    TEMPLATE_HEADER_NOTE,
    normalizeUploadedRows,
    analyzeUploadHeaders,
    validateMarginNumericRows,
    formatMarginDataIssues,
    expandPerUnitMetrics,
    applySelectedMetricToRows,
    selectDefaultComparisonPeriods,
    isRatioDenominator,
    calculateGlobalMetrics,
    calculateDimensionPVMEffects,
    calculateBottomUpPVMEffects,
    calculateAttributionEffects,
    buildUnitMetricLabel,
    buildMetricDisplayLabel,
    formatPeriodLabel,
    formatMetricNumber,
    formatSignedMetricNumber,
    formatMetricValue,
    formatSignedMetricValue,
    formatContributionLabel,
    escapeCsvCell,
    neutralizeSpreadsheetTextCell
};

globalThis.MarginEngine = MarginEngine;
if (typeof module !== 'undefined' && module.exports) module.exports = MarginEngine;
})();
