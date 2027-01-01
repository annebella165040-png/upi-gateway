<?php
/**
 * Small PHP client for the UPI gateway. Needs PHP 7.4+ and cURL.
 *
 *   $upi = new Colombus(getenv('COLOMBUS_KEY'));
 *   $qr  = $upi->createQr(499, ['note' => 'INV-204']);   // show $qr['payment_url'] to the customer
 *   if ($upi->isPaid($qr['order_id'], 499)) { ... deliver once ... }
 */
class Colombus
{
    private string $key;
    private string $base;

    public function __construct(string $key, string $base = '__BASE__')
    {
        if ($key === '') { throw new InvalidArgumentException('API key is empty'); }
        $this->key = $key;
        $this->base = rtrim($base, '/');
    }

    /** Makes an order. Returns order_id, amount, qr_url, payment_url and more. */
    public function createQr($amount, array $more = []): array
    {
        return $this->call('POST', '/api/v1/create-qr', ['amount' => $amount] + $more)['data'];
    }

    /** The full answer of verify. Look at ['data']['status']: PENDING, PAID or EXPIRED. */
    public function verify(string $orderId): array
    {
        return $this->call('GET', '/api/v1/verify?order_id=' . rawurlencode($orderId));
    }

    /** True only for a real (live) payment of the price you expect. */
    public function isPaid(string $orderId, $price): bool
    {
        $r = $this->verify($orderId);
        return $r['mode'] === 'live' && $r['data']['status'] === 'PAID' && $r['data']['requested_amount'] === number_format((float) $price, 2, '.', '');
    }

    /** Checks a webhook. Returns the event, or null when the signature is wrong or too old. */
    public static function webhook(string $secret, string $body, array $server): ?array
    {
        $time = $server['HTTP_X_COLOMBUS_TIMESTAMP'] ?? '';
        $good = 'sha256=' . hash_hmac('sha256', $time . '.' . $body, $secret);
        if (!hash_equals($good, $server['HTTP_X_COLOMBUS_SIGNATURE'] ?? '') || abs(time() - (int) $time) > 300) { return null; }
        return json_decode($body, true);
    }

    private function call(string $method, string $path, array $data = []): array
    {
        $c = curl_init($this->base . $path);
        curl_setopt_array($c, [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 20, CURLOPT_HTTPHEADER => ['X-API-Key: ' . $this->key]]);
        if ($method === 'POST') { curl_setopt($c, CURLOPT_POSTFIELDS, http_build_query($data)); }
        $raw = curl_exec($c);
        $fail = curl_error($c);
        curl_close($c);
        $j = json_decode((string) $raw, true);
        if (!is_array($j)) { throw new RuntimeException($fail ?: 'The gateway did not answer'); }
        if (($j['status'] ?? '') === 'error') { throw new RuntimeException($j['message'] ?? 'Error'); }
        return $j;
    }
}
