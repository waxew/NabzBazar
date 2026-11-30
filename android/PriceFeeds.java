package io.github.mahdikgz.cryptomarket;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import javax.net.ssl.HttpsURLConnection;

final class PriceFeeds {
    private static final String NOBITEX = "https://apiv2.nobitex.ir/market/";
    private static final String WALLEX = "https://api.wallex.ir/v1/";

    static String exchangeUrl(String provider, String type, String symbol, int days, long now) {
        boolean wallex = "wallex".equals(provider);
        if (!wallex && !"nobitex".equals(provider)) throw new IllegalArgumentException("Provider");
        String base = wallex ? WALLEX : NOBITEX;
        if ("markets".equals(type)) return base + (wallex ? "markets" : "stats?dstCurrency=rls");
        String suffix = wallex ? "TMN" : "IRT";
        if (!"chart".equals(type) || symbol == null || !symbol.matches("[A-Z0-9]{1,24}" + suffix)
            || !(days == 1 || days == 7 || days == 30 || days == 90)) throw new IllegalArgumentException("Chart");
        String resolution = days == 90 ? (wallex ? "1D" : "D") : "60";
        return base + "udf/history?symbol=" + symbol + "&resolution=" + resolution
            + "&from=" + (now - days * 86400L) + "&to=" + now;
    }

    static String globalUrl(String currency, String ids) throws Exception {
        if (!currency.matches("usd|eur|gbp|aed") || !ids.matches("[a-z0-9_,-]{1,2000}")) throw new IllegalArgumentException("IDs");
        return "https://api.coingecko.com/api/v3/coins/markets?vs_currency=" + currency
            + "&ids=" + URLEncoder.encode(ids, "UTF-8") + "&per_page=50&page=1";
    }

    static String get(String url) throws Exception {
        HttpsURLConnection connection = (HttpsURLConnection) new URL(url).openConnection();
        connection.setInstanceFollowRedirects(false);
        connection.setUseCaches(false);
        connection.setConnectTimeout(6500);
        connection.setReadTimeout(6500);
        connection.setRequestProperty("Accept", "application/json");
        try {
            int status = connection.getResponseCode();
            if (status != 200) throw new IllegalStateException("HTTP " + status);
            try (InputStream input = connection.getInputStream(); ByteArrayOutputStream output = new ByteArrayOutputStream()) {
                byte[] buffer = new byte[8192];
                int length;
                while ((length = input.read(buffer)) != -1) {
                    if (Thread.currentThread().isInterrupted() || output.size() + length > 6_000_000) throw new IllegalStateException("Response");
                    output.write(buffer, 0, length);
                }
                return new String(output.toByteArray(), StandardCharsets.UTF_8);
            }
        } finally {
            connection.disconnect();
        }
    }
}
