import 'package:flutter/material.dart' hide Text;
import 'package:flutter/services.dart';

import '../l10n/text.dart';
import '../utils/pin_rules.dart';

/// PIN-kod maydoni — telefonning O'Z raqamli klaviaturasi bilan.
///
/// Avval ilovada o'zimizning raqam tugmalarimiz bor edi (`PinPad`). Endi
/// tizim klaviaturasi (foydalanuvchi so'rovi, 2026-12-11): u tanish, tez,
/// ko'r foydalanuvchilar uchun ham ishlaydi, veb-versiyada (iPhone) ham
/// raqamli klaviatura chiqadi.
///
/// Xavfsizlik:
/// * raqamlar yashirin (`•`), ko'z tugmasi bilan ko'rsa bo'ladi;
/// * klaviatura "o'rganmaydi" (`enableIMEPersonalizedLearning: false`) —
///   PIN takliflar qatorida chiqib qolmaydi;
/// * avtotuzatish va takliflar o'chiq.
class PinField extends StatefulWidget {
  const PinField({
    super.key,
    required this.controller,
    this.label = 'PIN-kod',
    this.labelWidget,
    this.hint,
    this.helper,
    this.errorText,
    this.validator,
    this.maxLength = kPinMaxLength,
    this.autofocus = false,
    this.focusNode,
    this.enabled = true,
    this.textInputAction = TextInputAction.done,
    this.onSubmitted,
    this.onChanged,
    this.autofillHints,
    this.suffix,
    this.visible,
    this.onVisibilityChanged,
  });

  final TextEditingController controller;
  final String label;

  /// Majburiy maydon belgisi kabi maxsus sarlavha (`requiredLabel`).
  final Widget? labelWidget;
  final String? hint;
  final String? helper;
  final String? errorText;

  /// `Form` ichida ishlatilganda.
  final FormFieldValidator<String>? validator;
  final int maxLength;
  final bool autofocus;
  final FocusNode? focusNode;
  final bool enabled;
  final TextInputAction textInputAction;
  final ValueChanged<String>? onSubmitted;
  final ValueChanged<String>? onChanged;

  /// Kirish oynasida — parollar menejeri (iCloud Keychain, Google)
  /// telefon + PIN'ni saqlab, keyin o'zi to'ldira olsin.
  final Iterable<String>? autofillHints;

  /// Ko'z tugmasidan oldingi qo'shimcha tugma (masalan "Yaratish").
  final Widget? suffix;

  /// Tashqaridan boshqarish (masalan yaratilgan PIN darhol ko'rinsin).
  final bool? visible;
  final ValueChanged<bool>? onVisibilityChanged;

  @override
  State<PinField> createState() => _PinFieldState();
}

class _PinFieldState extends State<PinField> {
  var _visible = false;

  bool get _shown => widget.visible ?? _visible;

  void _toggle() {
    final next = !_shown;
    if (widget.onVisibilityChanged != null) {
      widget.onVisibilityChanged!(next);
    } else {
      setState(() => _visible = next);
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return TextFormField(
      controller: widget.controller,
      focusNode: widget.focusNode,
      enabled: widget.enabled,
      autofocus: widget.autofocus,
      keyboardType: TextInputType.number,
      textInputAction: widget.textInputAction,
      obscureText: !_shown,
      obscuringCharacter: '•',
      autocorrect: false,
      enableSuggestions: false,
      enableIMEPersonalizedLearning: false,
      smartDashesType: SmartDashesType.disabled,
      smartQuotesType: SmartQuotesType.disabled,
      autofillHints: widget.autofillHints,
      inputFormatters: [
        FilteringTextInputFormatter.digitsOnly,
        LengthLimitingTextInputFormatter(widget.maxLength),
      ],
      style: theme.textTheme.titleMedium?.copyWith(
        letterSpacing: _shown ? 3 : 5,
        fontFeatures: const [FontFeature.tabularFigures()],
      ),
      onFieldSubmitted: widget.onSubmitted,
      onChanged: widget.onChanged,
      // Xato matni ham joriy yozuvda (lotin/kirill) ko'rinsin.
      validator: widget.validator == null
          ? null
          : (v) {
              final problem = widget.validator!(v);
              return problem == null ? null : t(problem);
            },
      decoration: InputDecoration(
        label: widget.labelWidget,
        labelText: widget.labelWidget == null ? t(widget.label) : null,
        hintText: widget.hint == null ? null : t(widget.hint!),
        helperText: widget.helper == null ? null : t(widget.helper!),
        helperMaxLines: 2,
        errorText: widget.errorText == null ? null : t(widget.errorText!),
        errorMaxLines: 3,
        prefixIcon: const Icon(Icons.password_rounded),
        suffixIcon: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            if (widget.suffix != null) widget.suffix!,
            IconButton(
              tooltip: t(_shown ? 'Yashirish' : 'Ko\'rsatish'),
              onPressed: widget.enabled ? _toggle : null,
              icon: Icon(_shown
                  ? Icons.visibility_off_outlined
                  : Icons.visibility_outlined),
            ),
          ],
        ),
      ),
    );
  }
}
