<?php

require_once __DIR__ . '/cors.php';
require_once __DIR__ . '/config.php';

$uri = $_SERVER['REQUEST_URI'] ?? '';
$path = parse_url($uri, PHP_URL_PATH) ?? '';

if (isset($_GET['path']) && !empty($_GET['path'])) {
    $path = trim((string) $_GET['path'], '/');
} elseif (isset($_GET['route']) && !empty($_GET['route'])) {
    $path = trim((string) $_GET['route'], '/');
} else {
    $path = preg_replace('#^.*?/index\.php/?#i', '/', $path);
    $path = preg_replace('#^.*?/(bvmt-api|bvmt/api|api)/?#i', '/', $path);
    $path = preg_replace('#^.*?/index\.php/?#i', '/', $path);
    $path = trim($path, '/');
}

if ($path === 'index.php') {
    $path = '';
}
$method = $_SERVER['REQUEST_METHOD'];

function matchRoute(string $path, string $target): bool
{
    $path = strtolower(trim($path, '/'));
    $target = strtolower(trim($target, '/'));
    if ($path === $target) return true;
    if (str_ends_with($path, '/' . $target)) return true;
    return false;
}

try {
    $pdo = getDb();

    match (true) {
        matchRoute($path, 'sectors') && $method === 'GET' => handleSectors($pdo),
        matchRoute($path, 'stocks') && $method === 'GET' => handleStocks($pdo),
        matchRoute($path, 'seance') && $method === 'GET' => handleSeance($pdo),
        (matchRoute($path, 'forecast/models') || matchRoute($path, 'models')) && $method === 'GET' => handleForecastModels($pdo),
        matchRoute($path, 'forecast/metrics') && $method === 'GET' => handleForecastMetrics($pdo),
        matchRoute($path, 'forecast') && $method === 'GET' => handleForecast($pdo),
        matchRoute($path, 'market/overview') && $method === 'GET' => handleMarketOverview($pdo),
        matchRoute($path, 'sentiment/news') && $method === 'GET' => handleSentimentNews($pdo),
        matchRoute($path, 'sentiment/predict') && $method === 'POST' => handleSentimentPredict($pdo),
        matchRoute($path, 'database/update-status') && $method === 'GET' => handleDatabaseUpdateStatus($pdo),
        matchRoute($path, 'database/update') && $method === 'POST' => handleDatabaseUpdate($pdo),
        matchRoute($path, 'auth/login') && $method === 'POST' => handleLogin($pdo),
        matchRoute($path, 'auth/register') && $method === 'POST' => handleRegister($pdo),
        matchRoute($path, 'auth/profile') && $method === 'PUT' => handleProfileUpdate($pdo),
        matchRoute($path, 'auth/me') && $method === 'GET' => handleMe($pdo),
        default => sendJson(['error' => 'Route not found', 'requested_path' => $path, 'request_uri' => $_SERVER['REQUEST_URI'] ?? ''], 404),
    };
} catch (PDOException $e) {
    sendJson(['error' => 'Database error: ' . $e->getMessage()], 500);
} catch (Throwable $e) {
    sendJson(['error' => $e->getMessage()], 500);
}

function handleSectors(PDO $pdo): void
{
    $cols = tableColumns($pdo, 'sector');
    $idCol = pickColumn($cols, ['id', 'id_sector', 'id_secteur']) ?? $cols[0];
    $nameCol = pickColumn($cols, ['nom', 'name', 'libelle', 'sector', 'secteur']) ?? $cols[1] ?? $cols[0];

    $rows = $pdo->query("SELECT `$idCol` AS id, `$nameCol` AS name FROM sector ORDER BY `$nameCol`")->fetchAll();
    sendJson($rows);
}

function stockTable(PDO $pdo): string
{
    $tables = $pdo->query('SHOW TABLES')->fetchAll(PDO::FETCH_COLUMN);
    if (in_array('stock', $tables, true)) {
        return 'stock';
    }
    if (in_array('stocks', $tables, true)) {
        return 'stocks';
    }
    throw new RuntimeException('No stock table found in database');
}

function normalizeKey(string $str): string
{
    $str = strtolower(trim($str));
    $str = preg_replace('/[\s\-\'\’]+/', '_', $str);
    $str = preg_replace('/[^a-z0-9_()]/', '', $str);
    return trim($str, '_');
}

function modelsDir(): string
{
    return __DIR__ . '/Models';
}

function getTickerAliases(): array
{
    return [
        'ab' => 'amen_bank',
        'mnp' => 'monoprix',
        'sfbt' => 'sfbt',
        'spdit' => 'spdit_-_sicaf',
        'tjari' => 'attijari_bank',
        'biat' => 'biat',
        'bh' => 'bh_bank',
        'tls' => 'tunisie_leasing_et_factoring',
        'bt' => 'banque_de_tunisie',
        'stb' => 'societe_tunisienne_de_banque',
        'bna' => 'banque_nationale_agricole',
        'icf' => 'icf_(industries_chimiques_du_fluor)',
        'atb' => 'arab_tunisian_bank',
        'uib' => 'union_internationale_de_banques',
        'atl' => 'atl_leasing',
        'pgh' => 'poulina_group_holding',
        'star' => 'star_assurances',
        'sotet' => 'sotetel',
        'bhass' => 'bh_assurance',
        'sotuv' => 'sotuver',
        'mgr' => 'sotumag',
        'siame' => 'siame',
        'tjl' => 'attijari_leasing',
        'stpil' => 'sotrapil',
        'bhl' => 'bh_leasing',
        'tpr' => 'tpr',
        'artes' => 'artes',
        'scb' => 'ciments_de_bizerte',
        'tre' => 'tunis_re',
        'cc' => 'carthage_cement',
        'nakl' => 'ennakl_automobiles',
        'tlnet' => 'telnet_holding',
        'lndor' => 'land__or',
        'oth' => 'one_tech_holding',
        'city' => 'city_cars',
        'sah' => 'sah_(lilas)',
        'stppr' => 'sotipapier',
        'dh' => 'delice_holding',
        'umed' => 'unimed',
    ];
}

function getModelFilesMap(): array
{
    $dir = modelsDir();
    $files = is_dir($dir) ? (scandir($dir) ?: []) : [];
    $map = [
        'forecast' => [],
        'metrics' => [],
        'model' => [],
        'scaler' => [],
    ];

    foreach ($files as $file) {
        if ($file === '.' || $file === '..' || $file === '_SUMMARY_p1_percompany.csv') {
            continue;
        }

        if (preg_match('/^(.+?)(?:_p1_percompany)?_forecast(?:\.csv)?$/i', $file, $m)) {
            $key = strtolower(trim($m[1]));
            $map['forecast'][$key] = $file;
        }

        if (preg_match('/^(.+?)(?:_p1_percompany)?_metrics(?:\.json)?$/i', $file, $m)) {
            $key = strtolower(trim($m[1]));
            $map['metrics'][$key] = $file;
        }

        if (preg_match('/^(.+?)(?:_p1_percompany)?_model(?:\.keras)?$/i', $file, $m)) {
            $key = strtolower(trim($m[1]));
            $map['model'][$key] = $file;
        }

        if (preg_match('/^(.+?)(?:_p1_percompany)?_scaler(?:\.pkl)?$/i', $file, $m)) {
            $key = strtolower(trim($m[1]));
            $map['scaler'][$key] = $file;
        }
    }

    return $map;
}

function resolveModelFile(string $slugOrTicker, string $type = 'forecast'): ?string
{
    $dir = modelsDir();
    $map = getModelFilesMap();
    $files = $map[$type] ?? [];
    $aliases = getTickerAliases();

    $raw = strtolower(trim($slugOrTicker));
    $norm = normalizeKey($slugOrTicker);
    $compact = str_replace('_', '', $norm);
    $aliased = $aliases[$raw] ?? $aliases[$norm] ?? null;

    $candidates = array_unique(array_filter([$raw, $norm, $compact, $aliased]));

    foreach ($candidates as $c) {
        if (isset($files[$c])) {
            return $dir . '/' . $files[$c];
        }
    }

    foreach ($files as $key => $file) {
        $normMapKey = normalizeKey($key);
        $compactMapKey = str_replace('_', '', $normMapKey);

        foreach ($candidates as $c) {
            if ($key === $c || $normMapKey === $c || $compactMapKey === str_replace('_', '', $c)) {
                return $dir . '/' . $file;
            }
        }
    }

    return null;
}

function resolveModelSlug(string $ticker, string $name): ?string
{
    $map = getModelFilesMap();
    $files = $map['forecast'] ?? [];
    $aliases = getTickerAliases();

    $rawTicker = strtolower(trim($ticker));
    $normTicker = normalizeKey($ticker);
    $rawName = strtolower(trim($name));
    $normName = normalizeKey($name);
    $alias = $aliases[$rawTicker] ?? $aliases[$normTicker] ?? null;

    $candidates = array_unique(array_filter([
        $rawTicker,
        $normTicker,
        $alias,
        $normName,
        $rawName,
    ]));

    foreach ($candidates as $c) {
        if (isset($files[$c])) {
            return $c;
        }
    }

    foreach ($files as $key => $file) {
        $normMapKey = normalizeKey($key);
        $compactMapKey = str_replace('_', '', $normMapKey);

        foreach ($candidates as $c) {
            if ($key === $c || $normMapKey === $c || $compactMapKey === str_replace('_', '', $c)) {
                return $key;
            }
        }
    }

    return $rawTicker ?: $normName;
}

function handleStocks(PDO $pdo): void
{
    $table = stockTable($pdo);
    $sectorFilter = $_GET['sector_id'] ?? null;

    $stockCols = tableColumns($pdo, $table);
    $nameCol = in_array('name', $stockCols, true) ? 's.name' : 's.ticker';

    $sql = "SELECT s.Isin AS id, s.ticker AS code, $nameCol AS name,
                   s.id_sector AS sector_id, sec.name AS sector_name
            FROM `$table` s
            LEFT JOIN sector sec ON sec.id_sector = s.id_sector";

    if ($sectorFilter) {
        $sql .= ' WHERE s.id_sector = :sector_id';
    }
    $sql .= ' ORDER BY s.ticker';

    $stmt = $pdo->prepare($sql);
    if ($sectorFilter) {
        $stmt->execute(['sector_id' => $sectorFilter]);
    } else {
        $stmt->execute();
    }

    $stocks = attachLatestSeance($pdo, $stmt->fetchAll());

    foreach ($stocks as &$stk) {
        $ticker = (string) ($stk['code'] ?? '');
        $name = (string) ($stk['name'] ?? '');
        $slug = resolveModelSlug($ticker, $name);
        $forecastPath = resolveModelFile($slug, 'forecast') ?? resolveModelFile($ticker, 'forecast') ?? resolveModelFile($name, 'forecast');
        $metricsPath = resolveModelFile($slug, 'metrics') ?? resolveModelFile($ticker, 'metrics') ?? resolveModelFile($name, 'metrics');
        $modelPath = resolveModelFile($slug, 'model') ?? resolveModelFile($ticker, 'model') ?? resolveModelFile($name, 'model');
        $scalerPath = resolveModelFile($slug, 'scaler') ?? resolveModelFile($ticker, 'scaler') ?? resolveModelFile($name, 'scaler');

        $stk['model_slug'] = $slug;
        $stk['has_model'] = ($forecastPath !== null && is_file($forecastPath));
        $stk['forecast_file'] = $forecastPath ? basename($forecastPath) : null;
        $stk['metrics_file'] = $metricsPath ? basename($metricsPath) : null;
        $stk['model_file'] = $modelPath ? basename($modelPath) : ($ticker . '_model.keras');
        $stk['scaler_file'] = $scalerPath ? basename($scalerPath) : ($ticker . '_scaler.pkl');
    }

    sendJson($stocks);
}

function attachLatestSeance(PDO $pdo, array $stocks): array
{
    if (empty($stocks)) {
        return $stocks;
    }

    $sql = 'SELECT sc.Isin AS stock_id, sc.Close AS close_price, sc.PrixOuverture AS open_price,
                   sc.High AS high_price, sc.Low AS low_price, sc.Volume AS volume,
                   (sc.Daily_Return * 100) AS variation, sc.Date AS session_date, sc.RSI_14 AS rsi
            FROM seance sc
            INNER JOIN (
                SELECT Isin, MAX(Date) AS max_date FROM seance GROUP BY Isin
            ) latest ON latest.Isin = sc.Isin AND latest.max_date = sc.Date';

    $latest = $pdo->query($sql)->fetchAll();
    $byStock = [];
    foreach ($latest as $row) {
        $byStock[(string) $row['stock_id']] = $row;
    }

    foreach ($stocks as &$stock) {
        $key = (string) $stock['id'];
        $stock = array_merge($stock, $byStock[$key] ?? [
            'close_price' => null,
            'open_price' => null,
            'high_price' => null,
            'low_price' => null,
            'volume' => null,
            'variation' => null,
            'session_date' => null,
            'rsi' => null,
        ]);
    }

    return $stocks;
}

function handleForecastModels(PDO $pdo): void
{
    $dir = modelsDir();
    $files = is_dir($dir) ? (scandir($dir) ?: []) : [];
    $rawModels = [];

    foreach ($files as $file) {
        if ($file === '.' || $file === '..' || $file === '_SUMMARY_p1_percompany.csv') {
            continue;
        }

        if (preg_match('/^(.+?)(?:_p1_percompany)?_forecast(?:\.csv)?$/i', $file, $m)) {
            $key = strtolower(trim($m[1]));
            $rawModels[$key]['forecast_file'] = $file;
            $rawModels[$key]['slug'] = $key;
        }
        if (preg_match('/^(.+?)(?:_p1_percompany)?_metrics(?:\.json)?$/i', $file, $m)) {
            $key = strtolower(trim($m[1]));
            $rawModels[$key]['metrics_file'] = $file;
            $rawModels[$key]['slug'] = $key;
        }
        if (preg_match('/^(.+?)(?:_p1_percompany)?_model(?:\.keras)?$/i', $file, $m)) {
            $key = strtolower(trim($m[1]));
            $rawModels[$key]['model_file'] = $file;
            $rawModels[$key]['slug'] = $key;
        }
        if (preg_match('/^(.+?)(?:_p1_percompany)?_scaler(?:\.pkl)?$/i', $file, $m)) {
            $key = strtolower(trim($m[1]));
            $rawModels[$key]['scaler_file'] = $file;
            $rawModels[$key]['slug'] = $key;
        }
    }

    $stocks = [];
    try {
        $table = stockTable($pdo);
        $stocks = $pdo->query("SELECT Isin AS id, ticker AS code, name, id_sector AS sector_id FROM `$table`")->fetchAll();
    } catch (Throwable $e) {}

    $stocksByTicker = [];
    $stocksByName = [];
    $aliases = getTickerAliases();
    $reverseAliases = array_flip($aliases);

    foreach ($stocks as $stk) {
        $stocksByTicker[strtolower(trim($stk['code']))] = $stk;
        $cleanName = strtolower(trim(preg_replace('/[^a-z0-9_()]/', '', preg_replace('/[\s\-\'\’]+/', '_', $stk['name'])), '_'));
        $stocksByName[$cleanName] = $stk;
    }

    $result = [];
    foreach ($rawModels as $slug => $data) {
        $ticker = strtoupper($reverseAliases[$slug] ?? $slug);
        $name = strtoupper(str_replace('_', ' ', $slug));
        $isin = 'BVMT-' . strtoupper($ticker);
        $sectorId = null;

        $matchedStock = $stocksByTicker[strtolower($slug)] 
            ?? $stocksByTicker[strtolower($ticker)] 
            ?? $stocksByName[$slug] 
            ?? null;

        if (!$matchedStock) {
            foreach ($stocksByName as $k => $s) {
                if (strpos($slug, $k) !== false || strpos($k, $slug) !== false) {
                    $matchedStock = $s;
                    break;
                }
            }
        }

        if ($matchedStock) {
            $ticker = $matchedStock['code'];
            $name = $matchedStock['name'] ?: $name;
            $isin = $matchedStock['id'];
            $sectorId = $matchedStock['sector_id'] ?? null;
        }

        $result[] = [
            'id' => $isin,
            'code' => $ticker,
            'name' => $name,
            'model_slug' => $slug,
            'has_model' => true,
            'model_file' => $data['model_file'] ?? ($slug . '_model.keras'),
            'scaler_file' => $data['scaler_file'] ?? ($slug . '_scaler.pkl'),
            'forecast_file' => $data['forecast_file'] ?? ($slug . '_forecast.csv'),
            'metrics_file' => $data['metrics_file'] ?? ($slug . '_metrics.json'),
            'sector_id' => $sectorId,
        ];
    }

    usort($result, fn($a, $b) => strcmp($a['code'], $b['code']));
    sendJson($result);
}

function getNextBusinessDays(string $startDate, int $count): array
{
    $dates = [];
    $current = new DateTime($startDate);

    while (count($dates) < $count) {
        $current->modify('+1 day');
        $dayOfWeek = (int) $current->format('N'); // 1 (Mon) to 7 (Sun)
        if ($dayOfWeek <= 5) {
            $dates[] = $current->format('Y-m-d');
        }
    }

    return $dates;
}

function handleForecast(PDO $pdo): void
{
    $slug = $_GET['slug'] ?? $_GET['ticker'] ?? $_GET['code'] ?? $_GET['stock_id'] ?? $_GET['id'] ?? '';
    if (!$slug) {
        sendJson(['error' => 'slug or ticker is required'], 400);
    }

    $file = resolveModelFile($slug, 'forecast');

    if (!$file || !is_file($file)) {
        try {
            $table = stockTable($pdo);
            $stmt = $pdo->prepare("SELECT ticker, name FROM `$table` WHERE Isin = :val OR ticker = :val2 LIMIT 1");
            $stmt->execute(['val' => $slug, 'val2' => $slug]);
            $row = $stmt->fetch();
            if ($row) {
                $file = resolveModelFile($row['ticker'], 'forecast') ?? resolveModelFile($row['name'], 'forecast');
            }
        } catch (Throwable $e) {}
    }

    if (!$file || !is_file($file)) {
        sendJson(['error' => 'Forecast not found for this stock (' . $slug . ')'], 404);
    }

    $rows = [];
    if (($handle = fopen($file, 'r')) !== false) {
        $headers = fgetcsv($handle);
        if ($headers) {
            while (($data = fgetcsv($handle)) !== false) {
                if (count($data) !== count($headers)) {
                    continue;
                }
                $row = array_combine($headers, $data);
                $rows[] = [
                    'target_date' => $row['Target_Date'] ?? null,
                    'horizon_day' => (int) ($row['Horizon_Day'] ?? 0),
                    'predicted_close_median' => (float) ($row['Predicted_Close_Median'] ?? 0),
                    'p10' => (float) ($row['P10'] ?? 0),
                    'p25' => (float) ($row['P25'] ?? 0),
                    'p75' => (float) ($row['P75'] ?? 0),
                    'p90' => (float) ($row['P90'] ?? 0),
                ];
            }
        }
        fclose($handle);
    }

    // Determine the latest historical seance date to project future trading dates
    $latestDate = null;
    try {
        $table = stockTable($pdo);
        $stmt = $pdo->prepare("SELECT MAX(sc.Date) as max_date 
                               FROM `$table` s 
                               JOIN seance sc ON sc.Isin = s.Isin 
                               WHERE s.Isin = :val OR s.ticker = :val2 OR s.name LIKE :val3");
        $stmt->execute(['val' => $slug, 'val2' => $slug, 'val3' => '%' . str_replace('_', ' ', $slug) . '%']);
        $maxDate = $stmt->fetchColumn();
        if ($maxDate) {
            $latestDate = $maxDate;
        }
    } catch (Throwable $e) {}

    if (!$latestDate) {
        try {
            $latestDate = $pdo->query("SELECT MAX(Date) FROM seance")->fetchColumn();
        } catch (Throwable $e) {}
    }

    if (!empty($rows) && $latestDate) {
        $futureDates = getNextBusinessDays($latestDate, count($rows));
        foreach ($rows as $idx => &$r) {
            if (isset($futureDates[$idx])) {
                $r['target_date'] = $futureDates[$idx];
            }
        }
    }

    sendJson($rows);
}

function handleForecastMetrics(PDO $pdo): void
{
    $slug = $_GET['slug'] ?? $_GET['ticker'] ?? $_GET['code'] ?? $_GET['stock_id'] ?? $_GET['id'] ?? '';
    if (!$slug) {
        sendJson(['error' => 'slug or ticker is required'], 400);
    }

    $file = resolveModelFile($slug, 'metrics');

    if (!$file || !is_file($file)) {
        try {
            $table = stockTable($pdo);
            $stmt = $pdo->prepare("SELECT ticker, name FROM `$table` WHERE Isin = :val OR ticker = :val2 LIMIT 1");
            $stmt->execute(['val' => $slug, 'val2' => $slug]);
            $row = $stmt->fetch();
            if ($row) {
                $file = resolveModelFile($row['ticker'], 'metrics') ?? resolveModelFile($row['name'], 'metrics');
            }
        } catch (Throwable $e) {}
    }

    if (!$file || !is_file($file)) {
        sendJson(['error' => 'Metrics not found for this stock (' . $slug . ')'], 404);
    }

    $content = file_get_contents($file);
    $metrics = json_decode($content ?: '', true);
    if (!is_array($metrics)) {
        sendJson(['error' => 'Invalid metrics file'], 500);
    }

    sendJson($metrics);
}

function handleSeance(PDO $pdo): void
{
    $stockId = $_GET['stock_id'] ?? null;
    if (!$stockId) {
        sendJson(['error' => 'stock_id is required'], 400);
    }

    $limit = min(365, max(1, (int) ($_GET['limit'] ?? 90)));

    // Resolve stock ISIN if id_stock or ticker passed
    $isin = $stockId;
    if (is_numeric($stockId) || strlen($stockId) < 12) {
        $stmtStock = $pdo->prepare('SELECT Isin FROM stock WHERE id_stock = :id OR ticker = :ticker OR Isin = :isin LIMIT 1');
        $stmtStock->execute(['id' => $stockId, 'ticker' => $stockId, 'isin' => $stockId]);
        $found = $stmtStock->fetchColumn();
        if ($found) $isin = $found;
    }

    $sql = 'SELECT Date AS session_date,
                   Close AS close_price,
                   PrixOuverture AS open_price,
                   High AS high_price,
                   Low AS low_price,
                   Volume AS volume,
                   (Daily_Return * 100) AS variation,
                   RSI_14 AS rsi,
                   MACD AS macd,
                   Signal_Line AS signal_line,
                   MACD_Histogram AS macd_histogram,
                   cmp,
                   Quantite AS quantite,
                   capitalisation
            FROM seance
            WHERE Isin = :isin
            ORDER BY Date DESC
            LIMIT ' . $limit;

    $stmt = $pdo->prepare($sql);
    $stmt->execute(['isin' => $isin]);
    $rows = $stmt->fetchAll();

    $formatted = array_map(function ($r) {
        return [
            'session_date' => $r['session_date'],
            'close_price' => $r['close_price'] !== null ? round((float) $r['close_price'], 3) : null,
            'open_price' => $r['open_price'] !== null ? round((float) $r['open_price'], 3) : null,
            'high_price' => $r['high_price'] !== null ? round((float) $r['high_price'], 3) : null,
            'low_price' => $r['low_price'] !== null ? round((float) $r['low_price'], 3) : null,
            'volume' => $r['volume'] !== null ? (float) $r['volume'] : 0,
            'variation' => $r['variation'] !== null ? round((float) $r['variation'], 2) : 0,
            'rsi' => $r['rsi'] !== null ? round((float) $r['rsi'], 2) : null,
            'macd' => $r['macd'] !== null ? round((float) $r['macd'], 4) : null,
            'signal_line' => $r['signal_line'] !== null ? round((float) $r['signal_line'], 4) : null,
            'macd_histogram' => $r['macd_histogram'] !== null ? round((float) $r['macd_histogram'], 4) : null,
            'cmp' => $r['cmp'] !== null ? round((float) $r['cmp'], 3) : null,
            'quantite' => $r['quantite'] !== null ? (int) $r['quantite'] : 0,
            'capitalisation' => $r['capitalisation'] !== null ? (float) $r['capitalisation'] : null,
        ];
    }, array_reverse($rows));

    sendJson($formatted);
}

function handleMarketOverview(PDO $pdo): void
{
    $table = stockTable($pdo);
    $stocksCount = (int) $pdo->query("SELECT COUNT(*) FROM `$table`")->fetchColumn();
    $sectorsCount = (int) $pdo->query('SELECT COUNT(*) FROM sector')->fetchColumn();

    $latestSql = "SELECT sc.Isin AS stock_id,
                         st.ticker AS code,
                         COALESCE(NULLIF(st.name, ''), st.ticker) AS name,
                         st.Isin AS isin,
                         sc.Close AS close_price,
                         sc.Volume AS volume,
                         (sc.Daily_Return * 100) AS variation,
                         sc.Date AS latest_date
                  FROM seance sc
                  INNER JOIN `$table` st ON st.Isin = sc.Isin
                  INNER JOIN (
                      SELECT Isin, MAX(Date) AS max_date FROM seance GROUP BY Isin
                  ) latest ON latest.Isin = sc.Isin AND latest.max_date = sc.Date";

    $latestRows = $pdo->query($latestSql)->fetchAll();

    $totalVolume = 0;
    $variations = [];
    foreach ($latestRows as $row) {
        $totalVolume += (float) ($row['volume'] ?? 0);
        if (isset($row['variation']) && $row['variation'] !== null) {
            $variations[] = (float) $row['variation'];
        }
    }

    usort($latestRows, fn($a, $b) => (float) ($b['variation'] ?? 0) <=> (float) ($a['variation'] ?? 0));
    $topGainers = array_slice(array_values(array_filter($latestRows, fn($r) => (float) ($r['variation'] ?? 0) > 0)), 0, 5);
    $losers = array_values(array_filter($latestRows, fn($r) => (float) ($r['variation'] ?? 0) < 0));
    usort($losers, fn($a, $b) => (float) ($a['variation'] ?? 0) <=> (float) ($b['variation'] ?? 0));
    $topLosers = array_slice($losers, 0, 5);

    // Latest news from sentiment table
    $newsSql = "SELECT id, isin, ticker, valeur, contenu, date_publication, date,
                       sentiment_score, sentiment_label, confidence, key_points
                FROM sentiment
                ORDER BY date DESC, id DESC
                LIMIT 10";
    $latestNews = [];
    try {
        $newsRows = $pdo->query($newsSql)->fetchAll();
        foreach ($newsRows as $n) {
            $kp = json_decode($n['key_points'] ?? '', true);
            $latestNews[] = [
                'id' => (int) $n['id'],
                'isin' => $n['isin'],
                'ticker' => $n['ticker'],
                'valeur' => $n['valeur'],
                'contenu' => $n['contenu'],
                'date' => $n['date'] ?: $n['date_publication'],
                'sentiment_score' => (float) $n['sentiment_score'],
                'sentiment_label' => $n['sentiment_label'] ?: 'neutral',
                'confidence' => round(((float) ($n['confidence'] ?? 0.8)) * 100, 1),
                'key_points' => is_array($kp) ? $kp : ($n['key_points'] ? [$n['key_points']] : []),
            ];
        }
    } catch (Throwable) {
        $latestNews = [];
    }

    sendJson([
        'total_stocks' => $stocksCount,
        'total_sectors' => $sectorsCount,
        'total_volume' => $totalVolume,
        'average_variation' => count($variations) ? round(array_sum($variations) / count($variations), 2) : 0,
        'top_gainers' => $topGainers,
        'top_losers' => $topLosers,
        'latest_news' => $latestNews,
    ]);
}

function handleSentimentNews(PDO $pdo): void
{
    $stockId = $_GET['stock_id'] ?? $_GET['isin'] ?? $_GET['ticker'] ?? null;
    $limit = min(100, max(1, (int) ($_GET['limit'] ?? 20)));

    $where = [];
    $params = [];

    if ($stockId) {
        $stockId = trim($stockId);
        $where[] = "(isin = :st1 OR ticker = :st2 OR valeur LIKE :st3)";
        $params['st1'] = $stockId;
        $params['st2'] = $stockId;
        $params['st3'] = '%' . $stockId . '%';
    }

    if (!empty($_GET['sentiment'])) {
        $where[] = "sentiment_label = :sent";
        $params['sent'] = strtolower(trim($_GET['sentiment']));
    }

    $whereClause = count($where) ? 'WHERE ' . implode(' AND ', $where) : '';
    $sql = "SELECT id, isin, ticker, valeur, contenu, date_publication, date,
                   sentiment_score, sentiment_label, confidence, key_points
            FROM sentiment
            $whereClause
            ORDER BY date DESC, id DESC
            LIMIT $limit";

    $stmt = $pdo->prepare($sql);
    $stmt->execute($params);
    $rows = $stmt->fetchAll();

    $items = [];
    foreach ($rows as $r) {
        $kp = json_decode($r['key_points'] ?? '', true);
        $score = (float) $r['sentiment_score'];
        $label = strtolower($r['sentiment_label'] ?: 'neutral');
        
        $impact = match(true) {
            $label === 'positive' && $score >= 0.5 => 'Fortement Haussier (+2.5% à +5.0%)',
            $label === 'positive' => 'Modérément Haussier (+0.8% à +2.0%)',
            $label === 'negative' && $score <= -0.5 => 'Fortement Baissier (-2.5% à -6.0%)',
            $label === 'negative' => 'Modérément Baissier (-0.8% à -2.0%)',
            default => 'Neutre / Stable (-0.5% à +0.5%)',
        };

        $items[] = [
            'id' => (int) $r['id'],
            'isin' => $r['isin'],
            'ticker' => $r['ticker'],
            'valeur' => $r['valeur'],
            'contenu' => $r['contenu'],
            'date' => $r['date'] ?: $r['date_publication'],
            'sentiment_score' => $score,
            'sentiment_label' => $label,
            'confidence' => round(((float) ($r['confidence'] ?? 0.8)) * 100, 1),
            'impact' => $impact,
            'key_points' => is_array($kp) ? $kp : ($r['key_points'] ? [$r['key_points']] : []),
        ];
    }

    sendJson($items);
}

function getPythonExe(): string
{
    $candidates = [
        'C:/Users/yassi/AppData/Local/Programs/Python/Python313/python.exe',
        'C:\\Users\\yassi\\AppData\\Local\\Programs\\Python\\Python313\\python.exe',
        'python',
        'py',
    ];
    foreach ($candidates as $c) {
        if ($c === 'python' || $c === 'py' || file_exists($c)) {
            return $c;
        }
    }
    return 'python';
}

function handleSentimentPredict(PDO $pdo): void
{
    $body = getJsonBody();
    $text = trim($body['text'] ?? '');
    $stockName = trim($body['stock_name'] ?? $body['stock_id'] ?? '');

    if (!$text) {
        sendJson(['error' => 'Le texte de l\'actualité est obligatoire.'], 400);
    }

    // 1. Try fast local Sentiment micro-server first (port 5001 - instant memory-loaded LSTM)
    $payload = json_encode(['text' => $text, 'stock_name' => $stockName], JSON_UNESCAPED_UNICODE);
    $ch = curl_init('http://127.0.0.1:5001/');
    curl_setopt_array($ch, [
        CURLOPT_POST => true,
        CURLOPT_POSTFIELDS => $payload,
        CURLOPT_HTTPHEADER => ['Content-Type: application/json; charset=utf-8'],
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT => 4,
        CURLOPT_CONNECTTIMEOUT => 1,
    ]);
    $httpRes = curl_exec($ch);
    $httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);

    if ($httpRes && $httpCode === 200) {
        $parsed = json_decode($httpRes, true);
        if (is_array($parsed) && isset($parsed['status']) && $parsed['status'] === 'success') {
            sendJson($parsed);
        }
    }

    // 2. Fallback to CLI Python process
    $scriptPath = __DIR__ . '/Sentiment_Model/predict_sentiment.py';

    $tmpFile = tempnam(sys_get_temp_dir(), 'bvmt_sent_');
    file_put_contents($tmpFile, $payload);

    $python = 'C:\Users\yassi\AppData\Local\Programs\Python\Python313\python.exe';
    if (!file_exists($python)) {
        $python = getPythonExe();
    }
    $cmd = '"' . $python . '" ' . escapeshellarg($scriptPath) . ' ' . escapeshellarg($tmpFile) . ' 2>&1';
    $output = shell_exec($cmd);
    @unlink($tmpFile);

    if (!empty($output)) {
        $start = strpos($output, '{"status"');
        if ($start !== false) {
            $end = strrpos($output, '}');
            if ($end !== false && $end > $start) {
                $jsonStr = substr($output, $start, $end - $start + 1);
                $parsed = json_decode($jsonStr, true);
                if (is_array($parsed) && isset($parsed['status']) && $parsed['status'] === 'success') {
                    sendJson($parsed);
                }
            }
        }
    }

    // Fallback: rule-based calculation
    $positiveWords = ['hausse', 'croissance', 'progression', 'benefice', 'bénéfice', 'dividende', 'record', 'gain', 'positif', 'succès', 'achat'];
    $negativeWords = ['baisse', 'chute', 'perte', 'déficit', 'recul', 'alerte', 'crise', 'difficulte', 'difficulté', 'faillite', 'dégradation'];
    
    $lower = mb_strtolower($text, 'UTF-8');
    $pos = 0; foreach ($positiveWords as $w) { if (str_contains($lower, $w)) $pos++; }
    $neg = 0; foreach ($negativeWords as $w) { if (str_contains($lower, $w)) $neg++; }

    $label = ($pos > $neg) ? 'positive' : (($neg > $pos) ? 'negative' : 'neutral');
    $score = ($pos + $neg > 0) ? round(($pos - $neg) / ($pos + $neg), 2) : 0.0;
    $conf = min(95.0, 75.0 + abs($pos - $neg) * 5.0);

    $impact = match($label) {
        'positive' => 'Fortement Haussier (+2.5% à +5.0%)',
        'negative' => 'Modérément Baissier (-1.5% à -3.0%)',
        default => 'Neutre / Stable (-0.5% à +0.5%)',
    };
    $action = match($label) {
        'positive' => 'Achat / Renforcement sur repli',
        'negative' => 'Prudence / Allègement tactique',
        default => 'Conserver / Observer',
    };
    $target = $stockName ? " pour $stockName" : "";
    $recommendation = match($label) {
        'positive' => "L'actualité financière présente des signaux très favorables$target. Recommandation : Achat / Renforcement sur repli.",
        'negative' => "L'actualité fait état de pressions ou risques notables$target. Recommandation : Prudence / Allègement tactique.",
        default => "Information corporative sans catalyseur immédiat sur le cours$target. Recommandation : Conserver la position.",
    };

    sendJson([
        'status' => 'success',
        'sentiment_label' => $label,
        'sentiment_score' => $score,
        'confidence' => $conf,
        'stock' => $stockName,
        'impact' => $impact,
        'action' => $action,
        'recommendation' => $recommendation,
        'key_drivers' => $pos > $neg ? array_slice($positiveWords, 0, 2) : ($neg > $pos ? array_slice($negativeWords, 0, 2) : []),
    ]);
}

function handleRegister(PDO $pdo): void
{
    ensureUsersTable($pdo);
    $body = getJsonBody();

    $firstName = trim($body['first_name'] ?? '');
    $lastName = trim($body['last_name'] ?? '');
    $email = trim($body['email'] ?? '');
    $password = $body['password'] ?? '';
    $phone = trim($body['phone'] ?? '');

    if (!$firstName || !$lastName || !$email || !$password) {
        sendJson(['error' => 'All required fields must be filled'], 422);
    }

    $stmt = $pdo->prepare('SELECT id FROM users WHERE email = :email');
    $stmt->execute(['email' => $email]);
    if ($stmt->fetch()) {
        sendJson(['error' => 'Email already registered'], 409);
    }

    $stmt = $pdo->prepare(
        'INSERT INTO users (first_name, last_name, email, password, phone) VALUES (:first_name, :last_name, :email, :password, :phone)'
    );
    $stmt->execute([
        'first_name' => $firstName,
        'last_name' => $lastName,
        'email' => $email,
        'password' => password_hash($password, PASSWORD_DEFAULT),
        'phone' => $phone ?: null,
    ]);

    $user = fetchUserByEmail($pdo, $email);
    sendJson(['user' => publicUser($user), 'token' => encodeToken($user)], 201);
}

function handleLogin(PDO $pdo): void
{
    ensureUsersTable($pdo);
    $body = getJsonBody();
    $email = trim($body['email'] ?? '');
    $password = $body['password'] ?? '';

    if (!$email || !$password) {
        sendJson(['error' => 'Email and password are required'], 422);
    }

    $user = fetchUserByEmail($pdo, $email);
    if (!$user || !password_verify($password, $user['password'])) {
        sendJson(['error' => 'Invalid credentials'], 401);
    }

    sendJson(['user' => publicUser($user), 'token' => encodeToken($user)]);
}

function handleMe(PDO $pdo): void
{
    ensureUsersTable($pdo);
    $user = requireAuth($pdo);
    sendJson(['user' => publicUser($user)]);
}

function handleProfileUpdate(PDO $pdo): void
{
    ensureUsersTable($pdo);
    $user = requireAuth($pdo);
    $body = getJsonBody();

    $firstName = trim($body['first_name'] ?? $user['first_name']);
    $lastName = trim($body['last_name'] ?? $user['last_name']);
    $phone = trim($body['phone'] ?? ($user['phone'] ?? ''));
    $password = $body['password'] ?? null;

    $sql = 'UPDATE users SET first_name = :first_name, last_name = :last_name, phone = :phone';
    $params = [
        'first_name' => $firstName,
        'last_name' => $lastName,
        'phone' => $phone ?: null,
        'id' => $user['id'],
    ];

    if ($password) {
        $sql .= ', password = :password';
        $params['password'] = password_hash($password, PASSWORD_DEFAULT);
    }

    $sql .= ' WHERE id = :id';
    $pdo->prepare($sql)->execute($params);

    $updated = fetchUserById($pdo, (int) $user['id']);
    sendJson(['user' => publicUser($updated)]);
}

function ensureUsersTable(PDO $pdo): void
{
    $pdo->exec("CREATE TABLE IF NOT EXISTS users (
        id INT AUTO_INCREMENT PRIMARY KEY,
        first_name VARCHAR(100) NOT NULL,
        last_name VARCHAR(100) NOT NULL,
        email VARCHAR(255) NOT NULL UNIQUE,
        password VARCHAR(255) NOT NULL,
        phone VARCHAR(50) DEFAULT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )");
}

function fetchUserByEmail(PDO $pdo, string $email): ?array
{
    $stmt = $pdo->prepare('SELECT * FROM users WHERE email = :email LIMIT 1');
    $stmt->execute(['email' => $email]);
    $user = $stmt->fetch();
    return $user ?: null;
}

function fetchUserById(PDO $pdo, int $id): ?array
{
    $stmt = $pdo->prepare('SELECT * FROM users WHERE id = :id LIMIT 1');
    $stmt->execute(['id' => $id]);
    $user = $stmt->fetch();
    return $user ?: null;
}

function publicUser(array $user): array
{
    return [
        'id' => (int) $user['id'],
        'first_name' => $user['first_name'],
        'last_name' => $user['last_name'],
        'email' => $user['email'],
        'phone' => $user['phone'],
    ];
}

function encodeToken(array $user): string
{
    return base64_encode(json_encode(['id' => (int) $user['id'], 'email' => $user['email']]));
}

function decodeToken(?string $token): ?array
{
    if (!$token) return null;
    $token = str_starts_with($token, 'Bearer ') ? substr($token, 7) : $token;
    $payload = json_decode(base64_decode($token), true);
    return is_array($payload) ? $payload : null;
}

function requireAuth(PDO $pdo): array
{
    $headers = function_exists('getallheaders') ? getallheaders() : [];
    $authHeader = $headers['Authorization'] ?? $headers['authorization'] ?? '';
    $payload = decodeToken($authHeader);
    if (!$payload || empty($payload['id'])) {
        sendJson(['error' => 'Unauthorized'], 401);
    }
    $user = fetchUserById($pdo, (int) $payload['id']);
    if (!$user) {
        sendJson(['error' => 'Unauthorized'], 401);
    }
    return $user;
}

function handleDatabaseUpdateStatus(PDO $pdo): void
{
    $tz = new DateTimeZone('Africa/Tunis');
    $now = new DateTime('now', $tz);
    $dayOfWeek = (int) $now->format('N');
    $isWeekend = ($dayOfWeek === 6 || $dayOfWeek === 7);

    $latestDate = $pdo->query("SELECT MAX(Date) FROM seance")->fetchColumn();
    $totalSeances = (int) $pdo->query("SELECT COUNT(*) FROM seance")->fetchColumn();
    $stocksCount = (int) $pdo->query("SELECT COUNT(*) FROM stock")->fetchColumn();

    $updateDir = realpath(__DIR__ . '/../database/Update') ?: (__DIR__ . '/../database/Update');
    $engineeredFile = $updateDir . '/bvmt_feature_engineered.xlsx';
    $lastFileUpdate = file_exists($engineeredFile) ? date('Y-m-d H:i:s', filemtime($engineeredFile)) : null;

    sendJson([
        'is_weekend' => $isWeekend,
        'current_day' => $now->format('l'),
        'current_day_fr' => match($dayOfWeek) {
            1 => 'Lundi', 2 => 'Mardi', 3 => 'Mercredi', 4 => 'Jeudi',
            5 => 'Vendredi', 6 => 'Samedi', 7 => 'Dimanche', default => ''
        },
        'current_datetime' => $now->format('Y-m-d H:i:s'),
        'latest_seance_date' => $latestDate,
        'total_seances_count' => $totalSeances,
        'stocks_count' => $stocksCount,
        'last_file_update' => $lastFileUpdate,
        'eligible_for_update' => $isWeekend,
    ]);
}

function handleDatabaseUpdate(PDO $pdo): void
{
    $tz = new DateTimeZone('Africa/Tunis');
    $now = new DateTime('now', $tz);
    $dayOfWeek = (int) $now->format('N');
    $isWeekend = ($dayOfWeek === 6 || $dayOfWeek === 7);

    $force = isset($_GET['force']) && ($_GET['force'] === 'true' || $_GET['force'] === '1');
    if (!$isWeekend && !$force) {
        sendJson([
            'error' => 'La mise à jour de la base de données est réservée aux week-ends (Samedi et Dimanche).',
            'current_day' => $now->format('l'),
            'current_day_fr' => match($dayOfWeek) {
                1 => 'Lundi', 2 => 'Mardi', 3 => 'Mercredi', 4 => 'Jeudi',
                5 => 'Vendredi', 6 => 'Samedi', 7 => 'Dimanche', default => ''
            },
            'eligible' => false,
        ], 403);
    }

    $updateDir = realpath(__DIR__ . '/../database/Update') ?: (__DIR__ . '/../database/Update');
    $syncScript = $updateDir . '/sync_db_from_dataset.py';

    $uploadedFilePath = null;
    if (isset($_FILES['file']) && $_FILES['file']['error'] === UPLOAD_ERR_OK) {
        $tmpName = $_FILES['file']['tmp_name'];
        $origName = basename($_FILES['file']['name']);
        $uploadedFilePath = $updateDir . '/' . $origName;
        move_uploaded_file($tmpName, $uploadedFilePath);
    }

    $cmd = 'python "' . $syncScript . '"';
    if ($uploadedFilePath) {
        $cmd .= ' --file "' . $uploadedFilePath . '"';
    } elseif (isset($_GET['fetch']) && ($_GET['fetch'] === 'true' || $_GET['fetch'] === '1')) {
        $cmd .= ' --run-fetch';
    }

    $output = shell_exec($cmd . ' 2>&1');
    $result = json_decode(trim($output ?: ''), true);

    if (is_array($result)) {
        sendJson($result);
    } else {
        sendJson([
            'status' => 'info',
            'raw_output' => $output,
            'message' => 'Pipeline exécuté.',
        ]);
    }
}
