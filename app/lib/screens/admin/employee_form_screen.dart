import 'package:flutter/material.dart' hide Text;
import 'package:flutter/services.dart';

import '../../l10n/text.dart';
import '../../models/employee.dart';
import '../../models/payroll.dart';
import '../../models/staff_permission.dart';
import '../../models/work_section.dart';
import '../../services/employee_service.dart';
import '../../services/pin_status_center.dart';
import '../../theme/app_colors.dart';
import '../../ui/sheets.dart';
import '../../ui/surfaces.dart';
import '../../utils/money.dart';
import '../../utils/phone.dart';
import '../../utils/phone_input.dart';
import '../../utils/pin_rules.dart';
import '../../widgets/pin_field.dart';
import '../../widgets/required_label.dart';
import 'widgets/access_editor.dart';
import 'widgets/pay_editor.dart';

/// Xodim qo'shish yoki tahrirlash.
///
/// YANGI XODIM — uch bosqich bitta sahifada: ma'lumotlar, vakolatlar va
/// (ixtiyoriy) maosh. Hammasi ekranda tanlanadi va "Xodimni qo'shish"
/// bosilganda serverga BITTA so'rov ketadi — xodim vakolatlari va maoshi
/// bilan birga, bitta atomik yozuvda yaratiladi.
///
/// TAHRIRLASH — ism, PIN va faollik. Vakolatlar xodim sahifasidagi
/// alohida "Vakolatlar" ekranida o'zgartiriladi.
///
/// Familiya 2026-12-11 dan so'ralmaydi va saqlanmaydi.
class EmployeeFormScreen extends StatefulWidget {
  const EmployeeFormScreen({
    super.key,
    this.employee,
    @visibleForTesting this.service,
  });

  /// null bo'lsa - yangi xodim qo'shish, aks holda tahrirlash.
  final Employee? employee;

  /// Faqat sinov uchun.
  final EmployeeService? service;

  /// Kontentning eng katta kengligi (planshet, kompyuterdagi veb).
  static const maxContentWidth = 760.0;

  @override
  State<EmployeeFormScreen> createState() => _EmployeeFormScreenState();
}

class _EmployeeFormScreenState extends State<EmployeeFormScreen> {
  final _formKey = GlobalKey<FormState>();
  final _infoKey = GlobalKey();
  final _payKey = GlobalKey();

  late final _nameCtrl =
      TextEditingController(text: widget.employee?.fullName ?? '');
  late final _phoneCtrl = TextEditingController(
    text: widget.employee == null
        ? ''
        : UzPhoneInputFormatter.format(lastDigits(widget.employee!.phone, 9)),
  );
  final _pinCtrl = TextEditingController();
  final _monthlyCtrl = TextEditingController();
  late final _service = widget.service ?? EmployeeService();

  // Yangi xodim: vakolatlar va maosh — faqat ekranda, yuborilgunicha.
  var _sections = <WorkSection>{};
  var _permissions = <StaffPermission>{};
  SalaryType? _payType;
  var _pieces = <PieceKind>{};

  /// Ega ish turlarini o'zi o'zgartirdimi — unda bo'lim tanlovi ularni
  /// boshqa avtomatik almashtirmaydi.
  var _piecesTouched = false;

  late bool _active = widget.employee?.active ?? true;
  var _saving = false;
  var _done = false;
  var _pinVisible = false;
  String? _error;
  String? _phoneError;
  String? _pinError;
  String? _payError;

  bool get _isEdit => widget.employee != null;

  @override
  void dispose() {
    _nameCtrl.dispose();
    _phoneCtrl.dispose();
    _pinCtrl.dispose();
    _monthlyCtrl.dispose();
    super.dispose();
  }

  /// Saqlanmagan narsa bormi — chiqishdan oldin so'raladi.
  bool get _dirty {
    if (_done) return false;
    final e = widget.employee;
    if (e != null) {
      return _nameCtrl.text.trim() != e.fullName ||
          _pinCtrl.text.isNotEmpty ||
          _active != e.active;
    }
    return _nameCtrl.text.trim().isNotEmpty ||
        digitsOnly(_phoneCtrl.text).isNotEmpty ||
        _pinCtrl.text.isNotEmpty ||
        _sections.isNotEmpty ||
        _permissions.isNotEmpty ||
        _payType != null;
  }

  Future<void> _onPop(bool didPop, Object? _) async {
    if (didPop) return;
    if (_saving) return;
    if (_dirty) {
      final leave = await confirmAction(
        context,
        title: 'Saqlamasdan chiqasizmi?',
        message: _isEdit
            ? 'O\'zgarishlar saqlanmaydi.'
            : 'Kiritilgan ma\'lumotlar va tanlangan vakolatlar saqlanmaydi.',
        confirmLabel: 'Chiqish',
        destructive: true,
        icon: Icons.logout_rounded,
      );
      if (!leave) return;
    }
    _done = true;
    if (mounted) Navigator.of(context).pop();
  }

  // ------------------------------------------------------------ tanlov

  void _onAccess(Set<WorkSection> sections, Set<StaffPermission> permissions) {
    setState(() {
      _sections = sections;
      _permissions = permissions;
      if (!_piecesTouched) _pieces = defaultPiecesFor(sections);
    });
  }

  void _onPayType(SalaryType? type) => setState(() {
        _payType = type;
        _payError = null;
        if (type != null && type.hasPiece && !_piecesTouched) {
          _pieces = defaultPiecesFor(_sections);
        }
      });

  void _onPiece(PieceKind kind, bool on) => setState(() {
        _piecesTouched = true;
        _payError = null;
        _pieces = on ? ({..._pieces, kind}) : ({..._pieces}..remove(kind));
      });

  /// Maosh tanlovidagi xato ("Maosh turi" oynasidagi tekshiruv bilan bir xil).
  String? _payProblem() {
    final type = _payType;
    if (type == null) return null;
    if (type.hasFixed && parseMoney(_monthlyCtrl.text) <= 0) {
      return 'Oylik summani kiriting';
    }
    if (type.hasPiece && _pieces.isEmpty) {
      return 'Ishbayi uchun kamida bitta ish turini tanlang';
    }
    return null;
  }

  StaffPay? _pay() {
    final type = _payType;
    if (type == null) return null;
    return StaffPay(
      type: type,
      monthly: type.hasFixed ? parseMoney(_monthlyCtrl.text) : 0,
      pieces: type.hasPiece ? {..._pieces} : const {},
    );
  }

  // ------------------------------------------------------------ saqlash

  void _scrollTo(GlobalKey key) {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      final ctx = key.currentContext;
      if (ctx == null || !ctx.mounted) return;
      Scrollable.ensureVisible(
        ctx,
        duration: const Duration(milliseconds: 250),
        curve: Curves.easeOut,
        alignment: 0.02,
      );
    });
  }

  Future<void> _submit() async {
    FocusScope.of(context).unfocus();
    setState(() {
      _error = null;
      _phoneError = null;
      _pinError = null;
      _payError = _isEdit ? null : _payProblem();
    });
    if (!_formKey.currentState!.validate()) {
      _scrollTo(_infoKey);
      return;
    }
    if (_payError != null) {
      _scrollTo(_payKey);
      return;
    }
    setState(() => _saving = true);
    try {
      if (_isEdit) {
        await _saveEdit();
      } else {
        await _create();
      }
    } on EmployeeServiceException catch (e) {
      if (mounted) setState(() => _showServerError(e));
    } catch (_) {
      if (mounted) {
        setState(() => _error = 'Kutilmagan xatolik. Qayta urinib ko\'ring.');
      }
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  Future<void> _create() async {
    final pay = _pay();
    final created = await _service.createEmployee(
      name: _nameCtrl.text,
      phone: _phoneCtrl.text,
      pin: _pinCtrl.text,
      sections: _sections,
      permissions: _permissions,
      pay: pay,
    );
    if (!mounted) return;
    _done = true;
    // Xodim yaratildi — tugma endi "kutish" holatida turmaydi.
    setState(() => _saving = false);
    await showAppSheet<void>(
      context,
      (_) => _CreatedSheet(
        name: _nameCtrl.text.trim(),
        phone: normalizePhone(_phoneCtrl.text),
        pin: _pinCtrl.text,
        payMissing: pay != null && !created.paySaved,
      ),
    );
    if (mounted) Navigator.of(context).pop(created.id);
  }

  Future<void> _saveEdit() async {
    final e = widget.employee!;
    final name = _nameCtrl.text.trim();
    // Eski familiya ham bitta ism bo'lib saqlanishi kerak.
    final nameChanged = name != e.firstName || e.lastName.isNotEmpty;
    final activeChanged = _active != e.active;
    var queued = false;
    if (nameChanged || activeChanged) {
      final saved = await _service.updateEmployee(
        id: e.id,
        name: name,
        active: activeChanged ? _active : null,
      );
      queued = !saved;
    }
    // PIN alohida yo'l bilan o'zgaradi: hash faqat serverda hisoblanadi.
    if (_pinCtrl.text.isNotEmpty) {
      await _service.setPin(id: e.id, pin: _pinCtrl.text);
      PinStatusCenter.instance.markStrong(e.id);
    }
    if (!mounted) return;
    _done = true;
    showResult(
      context,
      queued
          ? 'Internet yo\'q — o\'zgarish aloqa tiklanganda saqlanadi'
          : 'Saqlandi',
    );
    Navigator.of(context).pop();
  }

  /// Server xatosi — iloji bo'lsa tegishli maydon ostida.
  void _showServerError(EmployeeServiceException e) {
    final code = e.code;
    final text = e.message;
    final lower = text.toLowerCase();
    final generic = code == null || code == 'bad_request';
    if (code == 'phone_taken' ||
        code == 'invalid_phone' ||
        (generic && lower.contains('telefon'))) {
      _phoneError = text;
      _scrollTo(_infoKey);
    } else if (code == 'weak_pin' || (generic && lower.contains('pin'))) {
      _pinError = text;
      _scrollTo(_infoKey);
    } else if (code == 'invalid_pay') {
      _payError = text;
      _scrollTo(_payKey);
    } else {
      _error = text;
    }
  }

  // ------------------------------------------------------------ ko'rinish

  String _summary() {
    final sections = [
      for (final s in WorkSection.values)
        if (_sections.contains(s)) s.shortLabel,
    ];
    return [
      sections.isEmpty ? 'Bo\'lim tanlanmagan' : sections.join(', '),
      '${_permissions.length} ta vakolat',
      _payType?.label ?? 'Maosh keyinroq',
    ].join(' · ');
  }

  @override
  Widget build(BuildContext context) {
    final keyboard = MediaQuery.of(context).viewInsets.bottom > 0;
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: _onPop,
      child: Scaffold(
        appBar: AppBar(
          title: Text(_isEdit ? 'Xodimni tahrirlash' : 'Yangi xodim'),
        ),
        body: Column(
          children: [
            Expanded(
              child: SingleChildScrollView(
                keyboardDismissBehavior:
                    ScrollViewKeyboardDismissBehavior.onDrag,
                padding: const EdgeInsets.fromLTRB(16, 12, 16, 28),
                child: Center(
                  child: ConstrainedBox(
                    constraints: const BoxConstraints(
                        maxWidth: EmployeeFormScreen.maxContentWidth),
                    child: Form(
                      key: _formKey,
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          _Step(
                            key: _infoKey,
                            number: _isEdit ? null : 1,
                            title: 'Xodim ma\'lumotlari',
                            subtitle: _isEdit
                                ? null
                                : 'Xodim shu telefon raqami va PIN-kod bilan '
                                    'kiradi',
                            child: _infoCard(),
                          ),
                          if (!_isEdit) ...[
                            const SizedBox(height: 28),
                            _Step(
                              number: 2,
                              title: 'Vakolatlar',
                              subtitle: 'Nimalarni ko\'ra va qila olishini '
                                  'belgilang — keyin xodim sahifasidan '
                                  'o\'zgartirish mumkin',
                              child: AccessEditor(
                                sections: _sections,
                                permissions: _permissions,
                                enabled: !_saving,
                                onChanged: _onAccess,
                              ),
                            ),
                            const SizedBox(height: 28),
                            _Step(
                              key: _payKey,
                              number: 3,
                              title: 'Maosh',
                              badge: 'Ixtiyoriy',
                              subtitle: 'Hozir belgilasangiz, xodim birinchi '
                                  'kundan to\'g\'ri hisoblanadi',
                              child: PayEditor(
                                type: _payType,
                                monthly: _monthlyCtrl,
                                pieces: _pieces,
                                enabled: !_saving,
                                error: _payError,
                                onType: _onPayType,
                                onPiece: _onPiece,
                                onMonthlyChanged: () {
                                  if (_payError != null) {
                                    setState(() => _payError = null);
                                  }
                                },
                              ),
                            ),
                          ],
                        ],
                      ),
                    ),
                  ),
                ),
              ),
            ),
            _BottomBar(
              error: _error,
              summary: _isEdit || keyboard ? null : _summary(),
              label: _isEdit ? 'Saqlash' : 'Xodimni qo\'shish',
              saving: _saving,
              onPressed: _submit,
            ),
          ],
        ),
      ),
    );
  }

  Widget _infoCard() {
    final e = widget.employee;
    return AppCard(
      padding: const EdgeInsets.fromLTRB(14, 16, 14, 14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          TextFormField(
            controller: _nameCtrl,
            enabled: !_saving,
            textCapitalization: TextCapitalization.words,
            textInputAction: TextInputAction.next,
            autocorrect: false,
            inputFormatters: [LengthLimitingTextInputFormatter(60)],
            decoration: InputDecoration(
              label: requiredLabel('Ism'),
              hintText: t('Xodimning ismi'),
              prefixIcon: const Icon(Icons.person_outline_rounded),
            ),
            validator: (v) =>
                (v?.trim().isEmpty ?? true) ? t('Ismni kiriting') : null,
          ),
          const SizedBox(height: 14),
          TextFormField(
            controller: _phoneCtrl,
            // Telefon raqami xodimni tizimda topish kaliti — u orqali
            // qaysi biznesga tegishli ekani aniqlanadi. Uni almashtirish
            // serverdagi indeksni qayta yozishni talab qiladi, shuning
            // uchun tahrirlashda o'zgartirilmaydi.
            readOnly: _isEdit,
            enabled: !_isEdit && !_saving,
            keyboardType: TextInputType.phone,
            textInputAction: TextInputAction.next,
            inputFormatters: const [UzPhoneInputFormatter()],
            onChanged: (_) {
              if (_phoneError != null) setState(() => _phoneError = null);
            },
            decoration: InputDecoration(
              label: requiredLabel('Telefon raqami'),
              hintText: '90 123 45 67',
              prefixText: '+998 ',
              prefixIcon: const Icon(Icons.phone_outlined),
              helperText: t(_isEdit
                  ? 'Raqamni o\'zgartirib bo\'lmaydi'
                  : 'Xodim shu raqam bilan kiradi'),
              errorText: _phoneError == null ? null : t(_phoneError!),
              errorMaxLines: 3,
            ),
            validator: (v) => _isEdit || isCompletePhone(v ?? '')
                ? null
                : t('Telefon raqamini to\'liq kiriting'),
          ),
          const SizedBox(height: 14),
          if (e != null && PinStatusCenter.instance.isWeak(e.id)) ...[
            const _WeakPinNote(),
            const SizedBox(height: 12),
          ],
          // 8–12 raqam (2026-12-11 dan): 4 xonada atigi 10 000 variant
          // bor, 8 xonada — 100 million. Oson PIN'lar (11111111,
          // 12345678) qabul qilinmaydi; server ham tekshiradi.
          LayoutBuilder(
            builder: (context, constraints) {
              void generate() => setState(() {
                    _pinCtrl.text = generatePin();
                    _pinVisible = true;
                    _pinError = null;
                  });
              // Juda tor maydonda (320 px telefon, katta shrift) yozuvli
              // tugma yorliqni ikki qatorga bo'lib yuborardi — ikonka.
              final compact = constraints.maxWidth < 290;
              return PinField(
                controller: _pinCtrl,
                enabled: !_saving,
                label: 'Yangi PIN-kod',
                labelWidget: _isEdit ? null : requiredLabel('PIN-kod'),
                helper: _isEdit
                    ? 'O\'zgartirmasangiz bo\'sh qoldiring. '
                        '$kPinMinLength–$kPinMaxLength raqam.'
                    : '$kPinMinLength–$kPinMaxLength raqam. «Yaratish» '
                        'tasodifiy PIN tuzib beradi.',
                errorText: _pinError,
                visible: _pinVisible,
                onVisibilityChanged: (v) => setState(() => _pinVisible = v),
                onChanged: (_) {
                  if (_pinError != null) setState(() => _pinError = null);
                },
                suffix: compact
                    ? IconButton(
                        tooltip: t('Yaratish — tasodifiy PIN'),
                        onPressed: _saving ? null : generate,
                        icon: const Icon(Icons.auto_awesome_rounded),
                      )
                    : TextButton(
                        onPressed: _saving ? null : generate,
                        child: const Text('Yaratish'),
                      ),
                validator: (v) {
                  final value = v ?? '';
                  if (_isEdit && value.isEmpty) return null;
                  return newPinProblem(value);
                },
              );
            },
          ),
          if (_isEdit) ...[
            const SizedBox(height: 8),
            SwitchListTile.adaptive(
              contentPadding: const EdgeInsets.only(left: 4),
              title: const Text('Faol'),
              subtitle: const Text('Nofaol xodim tizimga kira olmaydi'),
              value: _active,
              onChanged: _saving ? null : (v) => setState(() => _active = v),
            ),
          ],
        ],
      ),
    );
  }
}

/// Sahifa bo'limi: raqam, sarlavha va izoh.
class _Step extends StatelessWidget {
  const _Step({
    super.key,
    this.number,
    required this.title,
    this.subtitle,
    this.badge,
    required this.child,
  });

  final int? number;
  final String title;
  final String? subtitle;
  final String? badge;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(2, 0, 2, 10),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              if (number != null) ...[
                Container(
                  width: 28,
                  height: 28,
                  alignment: Alignment.center,
                  decoration: BoxDecoration(
                    color: context.colorPrimarySoft,
                    shape: BoxShape.circle,
                  ),
                  child: Text(
                    '$number',
                    style: theme.textTheme.labelLarge?.copyWith(
                      color: context.colorPrimaryInk,
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                ),
                const SizedBox(width: 10),
              ],
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Wrap(
                      spacing: 8,
                      runSpacing: 4,
                      crossAxisAlignment: WrapCrossAlignment.center,
                      children: [
                        Text(
                          title,
                          style: theme.textTheme.titleMedium
                              ?.copyWith(fontWeight: FontWeight.w700),
                        ),
                        if (badge != null)
                          TonePill(
                            label: badge!,
                            tone: StageTone.neutral,
                            dense: true,
                          ),
                      ],
                    ),
                    if (subtitle != null) ...[
                      const SizedBox(height: 2),
                      Text(
                        subtitle!,
                        style: theme.textTheme.bodySmall?.copyWith(height: 1.3),
                      ),
                    ],
                  ],
                ),
              ),
            ],
          ),
        ),
        child,
      ],
    );
  }
}

/// Pastda doim ko'rinib turadigan asosiy tugma (klaviatura ochilganda
/// ham) va tanlov xulosasi.
class _BottomBar extends StatelessWidget {
  const _BottomBar({
    required this.error,
    required this.summary,
    required this.label,
    required this.saving,
    required this.onPressed,
  });

  final String? error;
  final String? summary;
  final String label;
  final bool saving;
  final VoidCallback onPressed;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final media = MediaQuery.of(context);
    final keyboard = media.viewInsets.bottom > 0;
    return Container(
      decoration: BoxDecoration(
        color: context.colorSurface,
        border: Border(top: BorderSide(color: context.colorBorder)),
      ),
      padding: EdgeInsets.fromLTRB(
          16, 10, 16, 10 + (keyboard ? 0 : media.padding.bottom)),
      child: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(
              maxWidth: EmployeeFormScreen.maxContentWidth),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              if (error != null) ...[
                Container(
                  padding: const EdgeInsets.fromLTRB(12, 10, 12, 10),
                  decoration: BoxDecoration(
                    color: StageTone.danger.soft(context),
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Icon(Icons.error_outline_rounded,
                          size: 18, color: StageTone.danger.ink(context)),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(
                          error!,
                          style: theme.textTheme.bodySmall?.copyWith(
                            color: StageTone.danger.ink(context),
                            fontWeight: FontWeight.w600,
                            height: 1.3,
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 8),
              ],
              if (summary != null) ...[
                Text(
                  summary!,
                  textAlign: TextAlign.center,
                  style: theme.textTheme.bodySmall
                      ?.copyWith(color: context.colorTextSecondary),
                ),
                const SizedBox(height: 8),
              ],
              FilledButton(
                style: FilledButton.styleFrom(
                    minimumSize: const Size.fromHeight(50)),
                onPressed: saving ? null : onPressed,
                child: saving
                    ? const SizedBox(
                        width: 20,
                        height: 20,
                        child: CircularProgressIndicator(
                          strokeWidth: 2.2,
                          color: Colors.white,
                        ),
                      )
                    : Text(label),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Xodim qo'shilgach: kirish ma'lumotlari — egasi xodimga aytadi.
class _CreatedSheet extends StatelessWidget {
  const _CreatedSheet({
    required this.name,
    required this.phone,
    required this.pin,
    required this.payMissing,
  });

  final String name;
  final String phone;
  final String pin;
  final bool payMissing;

  /// "4821 7395" — o'qib berish oson bo'lsin.
  static String groupPin(String pin) {
    final b = StringBuffer();
    for (var i = 0; i < pin.length; i++) {
      if (i > 0 && i % 4 == 0) b.write(' ');
      b.write(pin[i]);
    }
    return b.toString();
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final shownPhone = formatPhoneForDisplay(phone);
    return SheetFrame(
      title: 'Xodim qo\'shildi',
      subtitle: name,
      actions: Row(
        children: [
          Expanded(
            child: OutlinedButton.icon(
              style: OutlinedButton.styleFrom(
                  minimumSize: const Size.fromHeight(50)),
              onPressed: () async {
                await Clipboard.setData(ClipboardData(
                  text: '${t('Telefon')}: $shownPhone\n'
                      '${t('PIN-kod')}: $pin',
                ));
                if (context.mounted) showResult(context, 'Nusxa olindi');
              },
              icon: const Icon(Icons.copy_rounded, size: 18),
              label: const Text('Nusxa olish'),
            ),
          ),
          const SizedBox(width: 10),
          Expanded(
            child: FilledButton(
              style: FilledButton.styleFrom(
                  minimumSize: const Size.fromHeight(50)),
              onPressed: () => Navigator.of(context).pop(),
              child: const Text('Tayyor'),
            ),
          ),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            'Kirish ma\'lumotlarini xodimga bering:',
            style: theme.textTheme.bodyMedium,
          ),
          const SizedBox(height: 12),
          AppCard(
            padding: const EdgeInsets.fromLTRB(14, 6, 14, 6),
            child: Column(
              children: [
                InfoRow(
                  icon: Icons.phone_outlined,
                  label: 'Telefon',
                  value: shownPhone,
                ),
                Divider(height: 1, color: context.colorBorder),
                InfoRow(
                  icon: Icons.password_rounded,
                  label: 'PIN-kod',
                  value: groupPin(pin),
                  emphasize: true,
                ),
              ],
            ),
          ),
          if (payMissing) ...[
            const SizedBox(height: 12),
            _Note(
              icon: Icons.info_outline_rounded,
              tone: StageTone.warning,
              text: 'Maosh turi saqlanmadi — uni xodimning «Maosh» sahifasida '
                  'belgilang.',
            ),
          ],
          const SizedBox(height: 12),
          const _Note(
            icon: Icons.lock_outline_rounded,
            tone: StageTone.neutral,
            text: 'PIN-kod hech qayerda ochiq saqlanmaydi. Xodim uni unutsa, '
                'unga yangisini berasiz.',
          ),
        ],
      ),
    );
  }
}

class _Note extends StatelessWidget {
  const _Note({required this.icon, required this.tone, required this.text});

  final IconData icon;
  final StageTone tone;
  final String text;

  @override
  Widget build(BuildContext context) {
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Icon(icon, size: 18, color: tone.ink(context)),
        const SizedBox(width: 8),
        Expanded(
          child: Text(
            text,
            style: Theme.of(context)
                .textTheme
                .bodySmall
                ?.copyWith(color: tone.ink(context), height: 1.35),
          ),
        ),
      ],
    );
  }
}

/// "Eski PIN" eslatmasi: PIN 8+ raqamli talabdan oldin qo'yilgan.
class _WeakPinNote extends StatelessWidget {
  const _WeakPinNote();

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: AppColors.warning.withValues(alpha: 0.1),
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: AppColors.warning.withValues(alpha: 0.35)),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Icon(Icons.shield_outlined, color: AppColors.warning, size: 20),
          const SizedBox(width: 10),
          Expanded(
            child: Text(
              'Bu xodimning PIN-kodi eski talabda qo\'yilgan (8 raqamdan kam '
              'bo\'lishi mumkin). Xavfsizlik uchun yangi PIN bering — '
              '«Yaratish» tugmasi tasodifiy PIN tuzib beradi.',
              style: theme.textTheme.bodySmall?.copyWith(height: 1.35),
            ),
          ),
        ],
      ),
    );
  }
}
