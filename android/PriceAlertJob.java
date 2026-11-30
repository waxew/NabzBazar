package io.github.mahdikgz.cryptomarket;

import android.app.job.JobParameters;
import android.app.job.JobService;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import org.json.JSONArray;
import org.json.JSONObject;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

public final class PriceAlertJob extends JobService {
    private static final ExecutorService NETWORK = Executors.newSingleThreadExecutor();
    private final Map<Integer, Future<?>> tasks = new HashMap<>();

    @Override public boolean onStartJob(JobParameters parameters) {
        Future<?> work = NETWORK.submit(() -> {
            try { checkPrices(); }
            finally {
                if (!Thread.currentThread().isInterrupted()) {
                    new Handler(Looper.getMainLooper()).post(() -> {
                        if (tasks.remove(parameters.getJobId()) != null) {
                            jobFinished(parameters, false);
                            PriceAlerts.schedule(this, false);
                        }
                    });
                }
            }
        });
        tasks.put(parameters.getJobId(), work);
        return true;
    }

    @Override public boolean onStopJob(JobParameters parameters) {
        Future<?> work = tasks.remove(parameters.getJobId());
        if (work != null) work.cancel(true);
        return true;
    }

    private void checkPrices() {
        if (!PriceAlerts.enabled(this)) return;
        JSONObject rules = PriceAlerts.rules(this);
        Map<String, ArrayList<JSONObject>> groups = new LinkedHashMap<>();
        for (Iterator<String> ids = rules.keys(); ids.hasNext();) {
            JSONObject rule = rules.optJSONObject(ids.next());
            if (rule != null && !rule.has("triggeredAt")) {
                groups.computeIfAbsent(rule.optString("currency"), key -> new ArrayList<>()).add(rule);
            }
        }
        for (Map.Entry<String, ArrayList<JSONObject>> group : groups.entrySet()) {
            if (Thread.currentThread().isInterrupted()) return;
            try {
                Map<String, Double> quotes = load(group.getKey(), group.getValue());
                for (JSONObject rule : group.getValue()) {
                    if (Thread.currentThread().isInterrupted()) return;
                    String key = group.getKey().startsWith("tmn-") ? rule.optString("pair") : rule.optString("coinId");
                    Double price = quotes.get(key);
                    if (price != null) PriceAlerts.evaluate(this, rule.optString("id"), price);
                }
            } catch (Exception unavailable) {
                Log.w("NabzPriceAlerts", "Price feed unavailable: " + group.getKey());
            }
        }
    }

    private static Map<String, Double> load(String currency, ArrayList<JSONObject> rules) throws Exception {
        Map<String, Double> quotes = new HashMap<>();
        if ("tmn-nobitex".equals(currency)) {
            String url = PriceFeeds.exchangeUrl("nobitex", "markets", "", 0, 0);
            JSONObject stats = new JSONObject(PriceFeeds.get(url)).getJSONObject("stats");
            for (JSONObject rule : rules) {
                String pair = rule.getString("pair");
                String symbol = pair.substring(0, pair.length() - 3).toLowerCase(Locale.ROOT);
                JSONObject quote = stats.optJSONObject(symbol + "-rls");
                if (quote != null && !quote.optBoolean("isClosed")) quotes.put(pair, quote.optDouble("latest") / 10);
            }
        } else if ("tmn-wallex".equals(currency)) {
            String url = PriceFeeds.exchangeUrl("wallex", "markets", "", 0, 0);
            JSONObject markets = new JSONObject(PriceFeeds.get(url)).getJSONObject("result").getJSONObject("symbols");
            for (JSONObject rule : rules) {
                String pair = rule.getString("pair");
                JSONObject market = markets.optJSONObject(pair);
                if (market != null && market.optBoolean("isMarketTypeEnable", true) && "TMN".equals(market.optString("quoteAsset"))) {
                    JSONObject quote = market.optJSONObject("stats");
                    if (quote != null) quotes.put(pair, quote.optDouble("lastPrice"));
                }
            }
        } else {
            LinkedHashSet<String> ids = new LinkedHashSet<>();
            for (JSONObject rule : rules) ids.add(rule.getString("coinId"));
            ArrayList<String> keys = new ArrayList<>(ids);
            for (int offset = 0; offset < keys.size(); offset += 10) {
                String joined = String.join(",", keys.subList(offset, Math.min(keys.size(), offset + 10)));
                JSONArray series = new JSONArray(PriceFeeds.get(PriceFeeds.globalUrl(currency, joined)));
                long now = System.currentTimeMillis();
                for (int index = 0; index < series.length(); index++) {
                    JSONObject quote = series.getJSONObject(index);
                    try {
                        long age = now - Instant.parse(quote.optString("last_updated")).toEpochMilli();
                        if (age >= -300000 && age <= 1800000) quotes.put(quote.getString("id"), quote.optDouble("current_price"));
                    } catch (Exception ignored) { }
                }
            }
        }
        return quotes;
    }
}
