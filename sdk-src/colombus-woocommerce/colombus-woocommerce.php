<?php
/**
 * Plugin Name: Colombus UPI for WooCommerce
 * Description: Take UPI payments in WooCommerce. The order is completed only after your server sees the payment as PAID.
 * Version: 1.0.0
 * Requires PHP: 7.4
 * Requires Plugins: woocommerce
 */
if (!defined('ABSPATH')) { exit; }

add_action('before_woocommerce_init', function () {
    if (class_exists('\Automattic\WooCommerce\Utilities\FeaturesUtil')) {
        \Automattic\WooCommerce\Utilities\FeaturesUtil::declare_compatibility('custom_order_tables', __FILE__, true);
        // The block checkout needs its own script, so this plugin works with the classic checkout.
        \Automattic\WooCommerce\Utilities\FeaturesUtil::declare_compatibility('cart_checkout_blocks', __FILE__, false);
    }
});

add_filter('woocommerce_payment_gateways', function ($list) { $list[] = 'WC_Gateway_Colombus'; return $list; });

add_action('plugins_loaded', function () {
    if (!class_exists('WC_Payment_Gateway')) { return; }

    class WC_Gateway_Colombus extends WC_Payment_Gateway
    {
        public function __construct()
        {
            $this->id = 'colombus';
            $this->method_title = 'Colombus UPI';
            $this->method_description = 'UPI QR and automatic confirmation. Webhook address: ' . esc_url(home_url('/?wc-api=colombus_hook'));
            $this->has_fields = false;
            $this->init_form_fields();
            $this->init_settings();
            $this->title = $this->get_option('title');
            $this->description = $this->get_option('description');
            add_action('woocommerce_update_options_payment_gateways_' . $this->id, [$this, 'process_admin_options']);
            add_action('woocommerce_receipt_' . $this->id, [$this, 'receipt']);
            add_action('woocommerce_api_colombus_hook', [$this, 'hook']);
            add_action('woocommerce_api_colombus_check', [$this, 'check']);
        }

        public function init_form_fields()
        {
            $this->form_fields = [
                'enabled' => ['title' => 'On / off', 'type' => 'checkbox', 'label' => 'Take UPI payments', 'default' => 'no'],
                'title' => ['title' => 'Title', 'type' => 'text', 'default' => 'UPI (PhonePe, Google Pay, Paytm)'],
                'description' => ['title' => 'Text', 'type' => 'textarea', 'default' => 'Scan a QR or pay with any UPI app.'],
                'base' => ['title' => 'Gateway address', 'type' => 'text', 'default' => '__BASE__'],
                'key' => ['title' => 'API key', 'type' => 'password', 'description' => 'From Connect Apps in your gateway account.'],
                'secret' => ['title' => 'Webhook secret', 'type' => 'password', 'description' => 'From the Webhook page. Recommended, so orders complete even when the customer closes the page.'],
            ];
        }

        public function is_available() { return parent::is_available() && $this->get_option('key') !== '' && get_woocommerce_currency() === 'INR'; }

        private function call($path, $data = null)
        {
            $args = ['timeout' => 20, 'headers' => ['X-API-Key' => $this->get_option('key')]];
            $url = rtrim($this->get_option('base'), '/') . $path;
            $r = $data === null ? wp_remote_get($url, $args) : wp_remote_post($url, $args + ['body' => $data]);
            if (is_wp_error($r)) { throw new Exception('The payment page could not be opened. Please try again.'); }
            $j = json_decode(wp_remote_retrieve_body($r), true);
            if (!is_array($j) || ($j['status'] ?? '') === 'error') { throw new Exception($j['message'] ?? 'The payment page could not be opened.'); }
            return $j;
        }

        public function process_payment($order_id)
        {
            $order = wc_get_order($order_id);
            try {
                $d = $this->call('/api/v1/create-qr', ['amount' => number_format((float) $order->get_total(), 2, '.', ''), 'note' => 'Order ' . $order->get_order_number()])['data'];
            } catch (Exception $e) {
                wc_add_notice($e->getMessage(), 'error');
                return ['result' => 'failure'];
            }
            $ids = (array) $order->get_meta('_colombus_ids');
            $ids[] = $d['order_id'];
            $order->update_meta_data('_colombus_ids', array_values(array_filter($ids)));
            $order->update_meta_data('_colombus_url', $d['payment_url']);
            $order->save();
            return ['result' => 'success', 'redirect' => $order->get_checkout_payment_url(true)];
        }

        public function receipt($order_id)
        {
            $order = wc_get_order($order_id);
            $data = ['pay' => $order->get_meta('_colombus_url'), 'check' => add_query_arg(['wc-api' => 'colombus_check', 'order' => $order_id, 'key' => $order->get_order_key()], home_url('/')), 'done' => $this->get_return_url($order)];
            wp_enqueue_script('colombus', rtrim($this->get_option('base'), '/') . '/checkout.js', [], null, true);
            wp_add_inline_script('colombus', '(function(d){function check(){return fetch(d.check,{method:"POST"}).then(function(r){return r.json()}).then(function(j){if(j.paid)location.href=d.done;return j.paid})}function open(){ColombusPay.open({payment_url:d.pay,onSuccess:check,onClose:check})}document.getElementById("colombus-pay").onclick=open;open();setInterval(check,6000)})(' . wp_json_encode($data) . ');');
            echo '<p>Your UPI payment window is open. If you closed it, press the button.</p><p><button type="button" class="button alt" id="colombus-pay">Pay by UPI</button></p>';
        }

        /** Asks the gateway itself. The browser's word is never enough. */
        private function settle($order, $gateway_id)
        {
            if ($order->is_paid()) { return true; }
            if (!in_array($gateway_id, (array) $order->get_meta('_colombus_ids'), true)) { return false; }
            $r = $this->call('/api/v1/verify?order_id=' . rawurlencode($gateway_id));
            $ok = $r['mode'] === 'live' && $r['data']['status'] === 'PAID' && $r['data']['requested_amount'] === number_format((float) $order->get_total(), 2, '.', '');
            if ($ok) { $order->payment_complete($r['data']['utr'] ?: $gateway_id); $order->add_order_note('UPI payment confirmed. ' . $gateway_id); }
            return $ok;
        }

        public function check()
        {
            $order = wc_get_order(absint($_GET['order'] ?? 0));
            if (!$order || !hash_equals($order->get_order_key(), sanitize_text_field(wp_unslash($_GET['key'] ?? '')))) { wp_send_json(['paid' => false], 404); }
            $paid = false;
            try { foreach (array_reverse((array) $order->get_meta('_colombus_ids')) as $id) { if ($paid = $this->settle($order, $id)) { break; } } } catch (Exception $e) { $paid = false; }
            wp_send_json(['paid' => $paid]);
        }

        public function hook()
        {
            $body = file_get_contents('php://input');
            $time = $_SERVER['HTTP_X_COLOMBUS_TIMESTAMP'] ?? '';
            $good = 'sha256=' . hash_hmac('sha256', $time . '.' . $body, $this->get_option('secret'));
            if ($this->get_option('secret') === '' || !hash_equals($good, $_SERVER['HTTP_X_COLOMBUS_SIGNATURE'] ?? '') || abs(time() - (int) $time) > 300) { status_header(401); exit; }
            $e = json_decode($body, true);
            if (($e['event'] ?? '') === 'payment.success' && preg_match('/^Order (.+)$/', (string) ($e['data']['note'] ?? ''), $m)) {
                $order = wc_get_order(absint(apply_filters('woocommerce_shortcode_order_tracking_order_id', $m[1])));
                if ($order) { try { $this->settle($order, $e['data']['order_id']); } catch (Exception $x) { status_header(500); exit; } }
            }
            status_header(200);
            exit;
        }
    }
});
