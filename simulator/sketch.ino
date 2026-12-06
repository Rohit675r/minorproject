#include <WiFi.h>
#include <HTTPClient.h>

// Serial-only mode works without a gateway. Set true for an available Private Gateway.
#ifdef SMARTENERGY_PRIVATE_GATEWAY
const bool sendToApi = true;
#else
const bool sendToApi = false;
#endif
const char* endpoint = "http://host.wokwi.internal:8000/api/v1/machines/MCH-001/readings";
const int loadPin = 34;

void setup() {
  Serial.begin(115200);
  if (sendToApi) WiFi.begin("Wokwi-GUEST", "", 6);
}

void loop() {
  delay(5000);
  float amps = roundf(analogRead(loadPin) * 200.0f / 4095.0f) / 10.0f;
  Serial.printf("Motor load %.1f A, %.2f kW\n", amps, sqrtf(3.0f) * 415 * amps * 0.85f / 1000);
  char payload[100];
  snprintf(payload, sizeof(payload), "{\"voltage\":415,\"current\":%.1f,\"pf\":0.85,\"seconds\":5}", amps);
  Serial.println(payload);
  if (!sendToApi) return;
  if (WiFi.status() != WL_CONNECTED) {
    Serial.println("WiFi unavailable. Interval skipped.");
    return;
  }
  HTTPClient http;
  http.begin(endpoint);
  http.addHeader("Content-Type", "application/json");
  int status = http.POST(String(payload));
  Serial.printf("HTTP %d\n", status);
  if (status > 0) Serial.println(http.getString());
  http.end();
}
