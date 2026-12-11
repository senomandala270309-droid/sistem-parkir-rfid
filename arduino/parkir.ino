#include <SPI.h>
#include <MFRC522.h>
#include <Servo.h>

// RC522 ke Arduino Uno:
// SDA/SS -> D10, SCK -> D13, MOSI -> D11, MISO -> D12, RST -> D9
#define SS_PIN 10
#define RST_PIN 9
#define SERVO_PIN 3

MFRC522 rfid(SS_PIN, RST_PIN);
Servo palang;

String command = "";
unsigned long lastRead = 0;
const unsigned long jedaBaca = 1800;

void setup() {
  Serial.begin(9600);
  SPI.begin();
  rfid.PCD_Init();
  palang.attach(SERVO_PIN);
  palang.write(0); // posisi tertutup; sesuaikan sudut mekanik
  Serial.println("INFO:Arduino siap. Tempelkan kartu RFID.");
}

void loop() {
  while (Serial.available()) {
    char c = Serial.read();
    if (c == '\\n' || c == '\\r') {
      command.trim();
      if (command == "OPEN") bukaPalang();
      command = "";
    } else {
      command += c;
    }
  }

  if (!rfid.PICC_IsNewCardPresent()) return;
  if (!rfid.PICC_ReadCardSerial()) return;

  unsigned long now = millis();
  if (now - lastRead >= jedaBaca) {
    String uid = "";
    for (byte i = 0; i < rfid.uid.size; i++) {
      if (rfid.uid.uidByte[i] < 0x10) uid += "0";
      uid += String(rfid.uid.uidByte[i], HEX);
    }
    uid.toUpperCase();
    Serial.print("CARD:");
    Serial.println(uid);
    lastRead = now;
  }
  rfid.PICC_HaltA();
  rfid.PCD_StopCrypto1();
}

void bukaPalang() {
  palang.write(90);
  delay(1800);
  palang.write(0);
  Serial.println("INFO:Palang kembali tertutup.");
}
