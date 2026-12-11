import 'dart:math';

import 'package:cscrm/utils/pin_rules.dart';
import 'package:flutter_test/flutter_test.dart';

/// PIN qoidalari — server bilan BIR XIL bo'lishi shart
/// (`backend/src/services/pin.test.ts` dagi misollar shu yerda ham).
void main() {
  group('isTrivialPin', () {
    test('oson PIN\'lar', () {
      for (final pin in [
        '11111111',
        '00000000',
        '12345678',
        '87654321',
        '90123456', // aylanib o'suvchi
        '01234567',
        '12121212',
        '12341234',
        '123123123',
        '123456789012',
      ]) {
        expect(isTrivialPin(pin), isTrue, reason: pin);
      }
    });

    test('oddiy PIN\'lar', () {
      for (final pin in [
        '48213907',
        '15031990',
        '11223344',
        '12345679',
        '97531864',
      ]) {
        expect(isTrivialPin(pin), isFalse, reason: pin);
      }
    });

    test('raqam bo\'lmasa — bu tekshiruvga tegishli emas', () {
      expect(isTrivialPin('abcabcab'), isFalse);
      expect(isTrivialPin('1'), isFalse);
    });
  });

  group('newPinProblem', () {
    test('to\'g\'ri PIN', () {
      expect(newPinProblem('48213907'), isNull);
      expect(newPinProblem('482139071593'), isNull);
    });

    test('qisqa, uzun, harf, oson', () {
      expect(newPinProblem(''), isNotNull);
      expect(newPinProblem('4821'), contains('Kamida 8'));
      expect(newPinProblem('4821390'), contains('hozir 7'));
      expect(newPinProblem('4821390715931'), contains('12'));
      expect(newPinProblem('4821a907'), isNotNull);
      expect(newPinProblem('12345678'), contains('oson'));
    });
  });

  test('isPinInput: kirishda eski 4 xonali PIN ham o\'tadi', () {
    expect(isPinInput('4821'), isTrue);
    expect(isPinInput('482139071593'), isTrue);
    expect(isPinInput('482'), isFalse);
    expect(isPinInput('4821390715931'), isFalse);
    expect(isPinInput('48a1'), isFalse);
  });

  test('generatePin: 8 raqam, hech qachon oson emas', () {
    final rng = Random(7);
    for (var i = 0; i < 2000; i++) {
      final pin = generatePin(random: rng);
      expect(pin, matches(RegExp(r'^\d{8}$')));
      expect(newPinProblem(pin), isNull, reason: pin);
    }
    expect(generatePin(length: 12), matches(RegExp(r'^\d{12}$')));
  });

  test('generatePin: oson PIN chiqsa qayta tuzadi', () {
    // Birinchi 8 ta raqam — 1,1,1,... (oson), keyingilari — 4,8,2,1,...
    final rng = _Scripted([1, 1, 1, 1, 1, 1, 1, 1, 4, 8, 2, 1, 3, 9, 0, 7]);
    expect(generatePin(random: rng), '48213907');
  });
}

class _Scripted implements Random {
  _Scripted(this._values);

  final List<int> _values;
  var _i = 0;

  @override
  int nextInt(int max) => _values[_i++];

  @override
  bool nextBool() => throw UnimplementedError();

  @override
  double nextDouble() => throw UnimplementedError();
}
