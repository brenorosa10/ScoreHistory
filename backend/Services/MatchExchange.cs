using System.Globalization;
using System.IO.Compression;
using System.Text;
using System.Xml.Linq;

namespace ScoreHistory.Api.Services;

public static class MatchExchange
{
    public sealed record Row(
        int Line,
        string? PlayedAtRaw,
        string? Opponent,
        string? Score,
        string? Result,
        string? Sport,
        string? Surface,
        string? Partner,
        string? SecondOpponent,
        string? Notes,
        string? Duration,
        string? Distance,
        string? Calories,
        string? HeartRate);

    public sealed record Issue(int Line, string Message);

    public sealed record Prepared(
        int Line,
        DateTime PlayedAt,
        string OpponentName,
        string Score,
        bool? Won,
        string Sport,
        string? Surface,
        string? PartnerName,
        string? SecondOpponentName,
        string? Notes,
        int? DurationMinutes,
        decimal? DistanceKm,
        int? Calories,
        int? AvgHeartRate);

    public const string Header =
        "data,adversario,placar,resultado,esporte,superficie,parceiro,segundo_adversario,observacoes,duracao_min,distancia_km,kcal,fc_media";

    public static string ToCsv(IEnumerable<(DateTime PlayedAt, string Opponent, string Score, bool? Won, string Sport, string? Surface, string? Partner, string? Second, string? Notes, int? DurationMinutes, decimal? DistanceKm, int? Calories, int? AvgHeartRate)> rows)
    {
        var builder = new StringBuilder();
        builder.Append(Header).Append('\n');
        foreach (var row in rows)
        {
            builder.Append(Csv(row.PlayedAt.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture))).Append(',');
            builder.Append(Csv(row.Opponent)).Append(',');
            builder.Append(Csv(row.Score)).Append(',');
            builder.Append(ResultLabel(row.Won)).Append(',');
            builder.Append(Csv(row.Sport)).Append(',');
            builder.Append(Csv(row.Surface)).Append(',');
            builder.Append(Csv(row.Partner)).Append(',');
            builder.Append(Csv(row.Second)).Append(',');
            builder.Append(Csv(row.Notes)).Append(',');
            builder.Append(row.DurationMinutes?.ToString(CultureInfo.InvariantCulture) ?? "").Append(',');
            builder.Append(row.DistanceKm?.ToString("0.##", CultureInfo.GetCultureInfo("pt-BR")) ?? "").Append(',');
            builder.Append(row.Calories?.ToString(CultureInfo.InvariantCulture) ?? "").Append(',');
            builder.Append(row.AvgHeartRate?.ToString(CultureInfo.InvariantCulture) ?? "").Append('\n');
        }

        return builder.ToString();
    }

    public static byte[] ToXlsx(IReadOnlyList<string[]> rows) =>
        ToWorkbook([("Partidas", rows)]);

    public static byte[] ToWorkbook(IReadOnlyList<(string Name, IReadOnlyList<string[]> Rows)> sheets)
    {
        if (sheets.Count == 0)
        {
            sheets = [("Partidas", [])];
        }

        var shared = new List<string>();
        var index = new Dictionary<string, int>();
        int Share(string value)
        {
            if (!index.TryGetValue(value, out var id))
            {
                id = shared.Count;
                shared.Add(value);
                index[value] = id;
            }

            return id;
        }

        var sheetXml = new List<string>();
        for (var s = 0; s < sheets.Count; s++)
        {
            var rows = sheets[s].Rows;
            var sheet = new StringBuilder();
            sheet.Append("""<?xml version="1.0" encoding="UTF-8" standalone="yes"?>""");
            sheet.Append("""<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>""");
            for (var r = 0; r < rows.Count; r++)
            {
                sheet.Append($"""<row r="{r + 1}">""");
                var cells = rows[r];
                for (var c = 0; c < cells.Length; c++)
                {
                    var id = Share(Neutralize(cells[c]));
                    sheet.Append($"""<c r="{ColumnName(c)}{r + 1}" t="s"><v>{id}</v></c>""");
                }

                sheet.Append("</row>");
            }

            sheet.Append("</sheetData></worksheet>");
            sheetXml.Add(sheet.ToString());
        }

        var sharedXml = new StringBuilder();
        sharedXml.Append("""<?xml version="1.0" encoding="UTF-8" standalone="yes"?>""");
        sharedXml.Append($"""<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="{shared.Count}" uniqueCount="{shared.Count}">""");
        foreach (var value in shared)
        {
            sharedXml.Append("<si><t xml:space=\"preserve\">");
            sharedXml.Append(System.Security.SecurityElement.Escape(value));
            sharedXml.Append("</t></si>");
        }

        sharedXml.Append("</sst>");

        using var stream = new MemoryStream();
        using (var zip = new ZipArchive(stream, ZipArchiveMode.Create, true))
        {
            var types = new StringBuilder();
            types.Append("""<?xml version="1.0" encoding="UTF-8" standalone="yes"?>""");
            types.Append("""<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>""");
            types.Append("""<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>""");
            for (var s = 0; s < sheets.Count; s++)
            {
                types.Append($"""<Override PartName="/xl/worksheets/sheet{s + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>""");
            }

            types.Append("""<Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/></Types>""");
            Write(zip, "[Content_Types].xml", types.ToString());
            Write(zip, "_rels/.rels", """
                <?xml version="1.0" encoding="UTF-8" standalone="yes"?>
                <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
                  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
                </Relationships>
                """);
            var workbook = new StringBuilder();
            workbook.Append("""<?xml version="1.0" encoding="UTF-8" standalone="yes"?>""");
            workbook.Append("""<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>""");
            var rels = new StringBuilder();
            rels.Append("""<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">""");
            for (var s = 0; s < sheets.Count; s++)
            {
                var safe = System.Security.SecurityElement.Escape(SafeSheetName(sheets[s].Name, s));
                workbook.Append($"""<sheet name="{safe}" sheetId="{s + 1}" r:id="rId{s + 1}"/>""");
                rels.Append($"""<Relationship Id="rId{s + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet{s + 1}.xml"/>""");
            }

            workbook.Append("</sheets></workbook>");
            rels.Append($"""<Relationship Id="rId{sheets.Count + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/></Relationships>""");
            Write(zip, "xl/workbook.xml", workbook.ToString());
            Write(zip, "xl/_rels/workbook.xml.rels", rels.ToString());
            for (var s = 0; s < sheetXml.Count; s++)
            {
                Write(zip, $"xl/worksheets/sheet{s + 1}.xml", sheetXml[s]);
            }
            Write(zip, "xl/sharedStrings.xml", sharedXml.ToString());
        }

        return stream.ToArray();
    }

    public static IReadOnlyList<(string Name, IReadOnlyList<string[]> Rows)> ReadWorkbook(byte[] bytes)
    {
        if (!IsZip(bytes))
        {
            throw new InvalidDataException("O arquivo não é um XLSX válido.");
        }

        using var stream = new MemoryStream(bytes);
        using var zip = new ZipArchive(stream, ZipArchiveMode.Read);
        GuardArchive(zip);
        var shared = ReadSharedStrings(zip.GetEntry("xl/sharedStrings.xml"));
        var names = ReadSheetNames(zip);
        var tables = new List<(string Name, IReadOnlyList<string[]> Rows)>();
        for (var i = 0; i < names.Count; i++)
        {
            var entry = zip.GetEntry($"xl/worksheets/sheet{i + 1}.xml");
            if (entry is null)
            {
                continue;
            }

            tables.Add((names[i], ReadSheet(entry, shared)));
        }

        return tables;
    }

    public static IReadOnlyList<string[]> ReadTable(string fileName, byte[] bytes)
    {
        if (fileName.EndsWith(".xlsx", StringComparison.OrdinalIgnoreCase))
        {
            if (!IsZip(bytes))
            {
                throw new InvalidDataException("O arquivo não é um XLSX válido.");
            }

            return ReadXlsx(bytes);
        }

        var text = Encoding.UTF8.GetString(bytes);
        if (text.StartsWith('\uFEFF'))
        {
            text = text[1..];
        }

        return ParseCsv(text);
    }

    public static IReadOnlyList<Row> ReadRows(IReadOnlyList<string[]> table)
    {
        if (table.Count == 0)
        {
            return [];
        }

        var header = table[0].Select(cell => NormalizeHeader(cell)).ToArray();
        int Col(string name)
        {
            for (var i = 0; i < header.Length; i++)
            {
                if (header[i] == name)
                {
                    return i;
                }
            }

            return -1;
        }

        var data = Col("data");
        var opponent = Col("adversario");
        var score = Col("placar");
        if (data < 0 || opponent < 0 || score < 0)
        {
            return [new Row(1, null, null, null, null, null, null, null, null, null, null, null, null, null)];
        }

        var result = Col("resultado");
        var sport = Col("esporte");
        var surface = Col("superficie");
        var partner = Col("parceiro");
        var second = Col("segundo_adversario");
        var notes = Col("observacoes");
        var duration = Col("duracao_min");
        var distance = Col("distancia_km");
        var calories = Col("kcal");
        var heartRate = Col("fc_media");
        string? Cell(string[] cells, int index) => index >= 0 && index < cells.Length ? cells[index] : null;

        var rows = new List<Row>();
        for (var i = 1; i < table.Count; i++)
        {
            var cells = table[i];
            if (cells.All(string.IsNullOrWhiteSpace))
            {
                continue;
            }

            rows.Add(new Row(
                i + 1,
                Cell(cells, data),
                Cell(cells, opponent),
                Cell(cells, score),
                Cell(cells, result),
                Cell(cells, sport),
                Cell(cells, surface),
                Cell(cells, partner),
                Cell(cells, second),
                Cell(cells, notes),
                Cell(cells, duration),
                Cell(cells, distance),
                Cell(cells, calories),
                Cell(cells, heartRate)));
        }

        return rows;
    }

    public static (IReadOnlyList<Prepared> Ok, IReadOnlyList<Issue> Issues) Validate(
        IReadOnlyList<Row> rows,
        Func<string, bool> sportAllowed)
    {
        if (rows.Count == 1 && rows[0].Line == 1 && rows[0].Opponent is null && rows[0].Score is null)
        {
            return ([], [new Issue(1, "Cabeçalho inválido. Use as colunas data, adversario e placar.")]);
        }

        var ok = new List<Prepared>();
        var issues = new List<Issue>();
        foreach (var row in rows)
        {
            if (string.IsNullOrWhiteSpace(row.Opponent))
            {
                issues.Add(new Issue(row.Line, "Adversário é obrigatório."));
                continue;
            }

            if (!TryDate(row.PlayedAtRaw, out var playedAt))
            {
                issues.Add(new Issue(row.Line, "Data inválida. Use AAAA-MM-DD."));
                continue;
            }

            var sport = string.IsNullOrWhiteSpace(row.Sport) ? Sports.Tennis : Sports.Normalize(row.Sport);
            if (sport is null)
            {
                issues.Add(new Issue(row.Line, "Esporte inválido."));
                continue;
            }

            if (!sportAllowed(sport))
            {
                issues.Add(new Issue(row.Line, "Esse esporte não está no seu perfil."));
                continue;
            }

            if (!TryResult(row.Result, out var won))
            {
                issues.Add(new Issue(row.Line, "Resultado inválido. Use V, D ou E."));
                continue;
            }

            if (!MatchEffort.TryMinutes(row.Duration, out var duration, out var durationError))
            {
                issues.Add(new Issue(row.Line, durationError!));
                continue;
            }

            if (!MatchEffort.TryKilometers(row.Distance, out var distance, out var distanceError))
            {
                issues.Add(new Issue(row.Line, distanceError!));
                continue;
            }

            if (!MatchEffort.TryCalories(row.Calories, out var calories, out var caloriesError))
            {
                issues.Add(new Issue(row.Line, caloriesError!));
                continue;
            }

            if (!MatchEffort.TryHeartRate(row.HeartRate, out var heartRate, out var heartRateError))
            {
                issues.Add(new Issue(row.Line, heartRateError!));
                continue;
            }

            var score = (row.Score ?? "").Trim();
            var scoreError = ScoreRules.Validate(score, won, sport);
            if (scoreError is not null)
            {
                issues.Add(new Issue(row.Line, scoreError));
                continue;
            }

            ok.Add(new Prepared(
                row.Line,
                playedAt,
                row.Opponent.Trim(),
                score,
                won,
                sport,
                Surfaces.Normalize(row.Surface),
                Sports.IsDoublesSport(sport) ? EmptyToNull(row.Partner) : null,
                Sports.IsDoublesSport(sport) ? EmptyToNull(row.SecondOpponent) : null,
                EmptyToNull(row.Notes),
                duration,
                distance,
                calories,
                heartRate));
        }

        return (ok, issues);
    }

    public static string ResultLabel(bool? won) => won switch
    {
        true => "V",
        false => "D",
        _ => "E"
    };

    private static bool TryResult(string? raw, out bool? won)
    {
        won = null;
        if (string.IsNullOrWhiteSpace(raw))
        {
            return true;
        }

        var value = raw.Trim();
        if (value.Equals("V", StringComparison.OrdinalIgnoreCase)
            || value.Equals("vitoria", StringComparison.OrdinalIgnoreCase)
            || value.Equals("vitória", StringComparison.OrdinalIgnoreCase)
            || value.Equals("true", StringComparison.OrdinalIgnoreCase))
        {
            won = true;
            return true;
        }

        if (value.Equals("D", StringComparison.OrdinalIgnoreCase)
            || value.Equals("derrota", StringComparison.OrdinalIgnoreCase)
            || value.Equals("false", StringComparison.OrdinalIgnoreCase))
        {
            won = false;
            return true;
        }

        if (value.Equals("E", StringComparison.OrdinalIgnoreCase)
            || value.Equals("empate", StringComparison.OrdinalIgnoreCase))
        {
            won = null;
            return true;
        }

        return false;
    }

    private static bool TryDate(string? raw, out DateTime playedAt)
    {
        playedAt = default;
        if (string.IsNullOrWhiteSpace(raw))
        {
            return false;
        }

        var styles = DateTimeStyles.AssumeUniversal | DateTimeStyles.AdjustToUniversal;
        if (DateTime.TryParseExact(raw.Trim(), ["yyyy-MM-dd", "dd/MM/yyyy"], CultureInfo.InvariantCulture, styles, out playedAt))
        {
            return true;
        }

        return DateTime.TryParse(raw.Trim(), CultureInfo.GetCultureInfo("pt-BR"), styles, out playedAt);
    }

    public static IReadOnlyList<string[]> ParseCsv(string text)
    {
        var rows = new List<string[]>();
        var row = new List<string>();
        var cell = new StringBuilder();
        var quoted = false;
        for (var i = 0; i < text.Length; i++)
        {
            var ch = text[i];
            if (quoted)
            {
                if (ch == '"')
                {
                    if (i + 1 < text.Length && text[i + 1] == '"')
                    {
                        cell.Append('"');
                        i++;
                    }
                    else
                    {
                        quoted = false;
                    }
                }
                else
                {
                    cell.Append(ch);
                }

                continue;
            }

            if (ch == '"')
            {
                quoted = true;
            }
            else if (ch == ',')
            {
                row.Add(cell.ToString());
                cell.Clear();
            }
            else if (ch == '\n')
            {
                row.Add(cell.ToString().TrimEnd('\r'));
                cell.Clear();
                rows.Add(row.ToArray());
                row = [];
            }
            else if (ch != '\r')
            {
                cell.Append(ch);
            }
        }

        if (cell.Length > 0 || row.Count > 0)
        {
            row.Add(cell.ToString());
            rows.Add(row.ToArray());
        }

        return rows;
    }

    private static IReadOnlyList<string[]> ReadXlsx(byte[] bytes)
    {
        using var stream = new MemoryStream(bytes);
        using var zip = new ZipArchive(stream, ZipArchiveMode.Read);
        GuardArchive(zip);
        var shared = ReadSharedStrings(zip.GetEntry("xl/sharedStrings.xml"));
        var sheet = zip.GetEntry("xl/worksheets/sheet1.xml")
            ?? zip.Entries.FirstOrDefault(entry => entry.FullName.StartsWith("xl/worksheets/sheet", StringComparison.OrdinalIgnoreCase));
        return sheet is null ? [] : ReadSheet(sheet, shared);
    }

    private static List<string[]> ReadSheet(ZipArchiveEntry sheet, List<string> shared)
    {
        using var reader = sheet.Open();
        var document = XDocument.Load(reader);
        XNamespace ns = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
        var rows = new List<string[]>();
        foreach (var row in document.Descendants(ns + "row"))
        {
            if (rows.Count >= 5000)
            {
                throw new InvalidDataException("A planilha tem linhas demais.");
            }

            var cells = new List<string>();
            var cursor = 0;
            foreach (var cell in row.Elements(ns + "c"))
            {
                var reference = cell.Attribute("r")?.Value ?? "";
                var column = 0;
                foreach (var character in reference)
                {
                    if (!char.IsLetter(character))
                    {
                        break;
                    }

                    column = column * 26 + char.ToUpperInvariant(character) - 'A' + 1;
                }

                column = Math.Max(0, column - 1);
                while (cells.Count < column)
                {
                    cells.Add("");
                }

                var type = cell.Attribute("t")?.Value;
                var value = cell.Element(ns + "v")?.Value ?? "";
                cells.Add(type == "s" && int.TryParse(value, out var id) && id >= 0 && id < shared.Count ? shared[id] : value);
                if (cells.Count > 40)
                {
                    throw new InvalidDataException("A planilha tem colunas demais.");
                }

                cursor = cells.Count;
            }

            _ = cursor;
            rows.Add(cells.ToArray());
        }

        return rows;
    }

    private static List<string> ReadSheetNames(ZipArchive zip)
    {
        var names = new List<string>();
        var entry = zip.GetEntry("xl/workbook.xml");
        if (entry is null)
        {
            return names;
        }

        using var reader = entry.Open();
        var document = XDocument.Load(reader);
        XNamespace ns = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
        foreach (var sheet in document.Descendants(ns + "sheet"))
        {
            names.Add(sheet.Attribute("name")?.Value ?? $"Planilha {names.Count + 1}");
        }

        return names;
    }

    private static string ColumnName(int index)
    {
        var name = "";
        var value = index + 1;
        while (value > 0)
        {
            value--;
            name = (char)('A' + value % 26) + name;
            value /= 26;
        }

        return name;
    }

    private static string SafeSheetName(string name, int index)
    {
        var cleaned = new string((name ?? "").Where(character => character is not ('\\' or '/' or '*' or '?' or ':' or '[' or ']')).ToArray()).Trim();
        if (cleaned.Length == 0)
        {
            cleaned = $"Planilha {index + 1}";
        }

        return cleaned.Length <= 31 ? cleaned : cleaned[..31];
    }

    private static List<string> ReadSharedStrings(ZipArchiveEntry? entry)
    {
        var list = new List<string>();
        if (entry is null)
        {
            return list;
        }

        using var reader = entry.Open();
        var document = XDocument.Load(reader);
        XNamespace ns = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
        foreach (var item in document.Descendants(ns + "si"))
        {
            list.Add(string.Concat(item.Descendants(ns + "t").Select(node => node.Value)));
        }

        return list;
    }

    private static string NormalizeHeader(string value)
    {
        var trimmed = value.Trim().TrimStart('\uFEFF').ToLowerInvariant();
        return trimmed
            .Replace("á", "a")
            .Replace("ã", "a")
            .Replace("â", "a")
            .Replace("é", "e")
            .Replace("í", "i")
            .Replace("ó", "o")
            .Replace("õ", "o")
            .Replace("ú", "u")
            .Replace("ç", "c")
            .Replace(" ", "_");
    }

    private static string? EmptyToNull(string? value) =>
        string.IsNullOrWhiteSpace(value) ? null : value.Trim();

    public static string Neutralize(string? value)
    {
        var text = value ?? "";
        if (text.Length > 0 && text[0] is '=' or '+' or '-' or '@')
        {
            return "'" + text;
        }

        return text;
    }

    private static bool IsZip(byte[] bytes) =>
        bytes.Length >= 4 && bytes[0] == 0x50 && bytes[1] == 0x4B && bytes[2] == 0x03 && bytes[3] == 0x04;

    private static void GuardArchive(ZipArchive zip)
    {
        if (zip.Entries.Count > 40)
        {
            throw new InvalidDataException("A planilha tem partes demais.");
        }

        long uncompressed = 0;
        var sheets = 0;
        foreach (var entry in zip.Entries)
        {
            uncompressed += entry.Length;
            if (uncompressed > 20_000_000)
            {
                throw new InvalidDataException("A planilha descompactada é grande demais.");
            }

            if (entry.FullName.StartsWith("xl/worksheets/sheet", StringComparison.OrdinalIgnoreCase))
            {
                sheets++;
            }
        }

        if (sheets > 8)
        {
            throw new InvalidDataException("A planilha tem abas demais.");
        }
    }

    private static string Csv(string? value)
    {
        var text = Neutralize(value);
        if (text.Contains('"') || text.Contains(',') || text.Contains('\n'))
        {
            return "\"" + text.Replace("\"", "\"\"") + "\"";
        }

        return text;
    }

    private static void Write(ZipArchive zip, string name, string content)
    {
        var entry = zip.CreateEntry(name, CompressionLevel.Fastest);
        using var writer = new StreamWriter(entry.Open(), new UTF8Encoding(false));
        writer.Write(content);
    }
}
