import 'package:flutter/material.dart' hide Text;

import '../../l10n/text.dart';
import '../../l10n/transliterate.dart';
import '../../models/product.dart';
import '../../services/product_service.dart';
import '../../theme/app_colors.dart';
import '../../theme/app_theme.dart';
import 'cart_line.dart';

/// Xizmat(lar) tanlash oynasi. Ikki rejimda ishlaydi:
///
///  * standart — har bir xizmat yonida [−] N [+]: bir yo'la bir nechta
///    xizmatni soni bilan belgilab, pastdagi bitta katta tugma bilan
///    qo'shiladi (`List<CartLine>` qaytadi). Qatorning o'zi bosilsa ham
///    soni bittaga oshadi — eng tez yo'l: "Gilam"ni uch marta bosish;
///  * [singleSelection] — soni so'ralmaydi, bitta xizmat bosilishi bilan
///    `Product` qaytadi (mavjud xizmatning turini almashtirish uchun).
///
/// Ilgari: xizmat tanlash → soni maydoniga yozish → "Yana qo'shish" →
/// ... → "Saqlash". Endi har bir xizmat uchun bitta bosish (foydalanuvchi
/// talabi, 2026-12-09: "xizmat qo'shish oson bo'lsin").
class ProductPickerSheet extends StatefulWidget {
  const ProductPickerSheet({
    super.key,
    this.singleSelection = false,
    @visibleForTesting this.products,
  });

  final bool singleSelection;

  /// Faqat sinov/rasm uchun — bazasiz xizmatlar.
  final Stream<List<Product>>? products;

  @override
  State<ProductPickerSheet> createState() => _ProductPickerSheetState();
}

class _ProductPickerSheetState extends State<ProductPickerSheet> {
  // Bir marta yaratiladi: build() ichida yaratilsa har setState yangi
  // oqim ochib, ro'yxatni "yuklanmoqda" holatiga qaytarib yuborardi.
  late final Stream<List<Product>> _productsStream =
      widget.products ?? ProductService().streamProducts();

  /// Xizmat ID → soni.
  final _counts = <String, int>{};
  final _search = TextEditingController();

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  int get _total => _counts.values.fold(0, (a, b) => a + b);

  void _tap(Product p) {
    if (widget.singleSelection) {
      Navigator.of(context).pop<Product>(p);
      return;
    }
    _change(p, 1);
  }

  void _change(Product p, int delta) {
    setState(() {
      final next = (_counts[p.id] ?? 0) + delta;
      if (next <= 0) {
        _counts.remove(p.id);
      } else {
        _counts[p.id] = next > 99 ? 99 : next;
      }
    });
  }

  void _save(List<Product> products) {
    final lines = [
      for (final p in products)
        if ((_counts[p.id] ?? 0) > 0)
          CartLine(product: p, quantity: _counts[p.id]!),
    ];
    Navigator.of(context).pop<List<CartLine>>(lines);
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final media = MediaQuery.of(context);
    return Padding(
      // Qidiruv maydoni ochganda klaviatura tugmani yopib qo'ymasin.
      padding: EdgeInsets.only(bottom: media.viewInsets.bottom),
      child: ConstrainedBox(
        constraints: BoxConstraints(maxHeight: media.size.height * 0.88),
        child: StreamBuilder<List<Product>>(
          stream: _productsStream,
          builder: (context, snapshot) {
            final products = snapshot.data ?? const <Product>[];
            final loading =
                snapshot.connectionState == ConnectionState.waiting &&
                    !snapshot.hasData;
            final q = searchKey(_search.text);
            final shown = q.isEmpty
                ? products
                : products.where((p) => searchKey(p.name).contains(q)).toList();
            final total = _total;

            return Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Center(
                  child: Container(
                    width: 40,
                    height: 4,
                    margin: const EdgeInsets.only(top: 10, bottom: 12),
                    decoration: BoxDecoration(
                      color: context.colorBorder,
                      borderRadius: BorderRadius.circular(99),
                    ),
                  ),
                ),
                Padding(
                  padding: const EdgeInsets.fromLTRB(Gap.page, 0, Gap.page, 4),
                  child: Text(
                    widget.singleSelection
                        ? 'Xizmat turini tanlang'
                        : 'Xizmat qo\'shish',
                    style: theme.textTheme.titleLarge,
                  ),
                ),
                if (!widget.singleSelection)
                  Padding(
                    padding:
                        const EdgeInsets.fromLTRB(Gap.page, 0, Gap.page, 8),
                    child: Text(
                      'Xizmatni bosing — har bosishda soni bittaga oshadi',
                      style: theme.textTheme.bodyMedium
                          ?.copyWith(color: context.colorTextSecondary),
                    ),
                  ),
                if (products.length > 7)
                  Padding(
                    padding:
                        const EdgeInsets.fromLTRB(Gap.page, 4, Gap.page, 8),
                    child: TextField(
                      controller: _search,
                      onChanged: (_) => setState(() {}),
                      decoration: InputDecoration(
                        isDense: true,
                        hintText: t('Xizmatni qidirish'),
                        prefixIcon: const Icon(Icons.search_rounded),
                        suffixIcon: _search.text.isEmpty
                            ? null
                            : IconButton(
                                tooltip: t('Tozalash'),
                                onPressed: () => setState(_search.clear),
                                icon: const Icon(Icons.close_rounded),
                              ),
                      ),
                    ),
                  ),
                Flexible(
                  child: loading
                      ? const Padding(
                          padding: EdgeInsets.symmetric(vertical: 48),
                          child: Center(child: CircularProgressIndicator()),
                        )
                      : products.isEmpty
                          ? Padding(
                              padding: const EdgeInsets.symmetric(
                                  horizontal: Gap.page, vertical: 40),
                              child: Text(
                                'Xizmatlar hali qo\'shilmagan.\n'
                                'Boshqaruvchi "Xizmatlar va narxlar" '
                                'bo\'limida qo\'shadi.',
                                textAlign: TextAlign.center,
                                style: theme.textTheme.bodyLarge,
                              ),
                            )
                          : ListView.separated(
                              shrinkWrap: true,
                              padding: const EdgeInsets.fromLTRB(
                                  Gap.page, 4, Gap.page, 12),
                              itemCount: shown.length,
                              separatorBuilder: (_, __) =>
                                  const SizedBox(height: 8),
                              itemBuilder: (context, i) => _ProductRow(
                                product: shown[i],
                                count: _counts[shown[i].id] ?? 0,
                                single: widget.singleSelection,
                                onTap: () => _tap(shown[i]),
                                onMinus: () => _change(shown[i], -1),
                                onPlus: () => _change(shown[i], 1),
                              ),
                            ),
                ),
                if (!widget.singleSelection)
                  Container(
                    padding: EdgeInsets.fromLTRB(
                        Gap.page, 10, Gap.page, 12 + media.padding.bottom),
                    decoration: BoxDecoration(
                      color: context.colorSurface,
                      border:
                          Border(top: BorderSide(color: context.colorBorder)),
                    ),
                    child: FilledButton.icon(
                      style: FilledButton.styleFrom(
                        minimumSize: const Size.fromHeight(54),
                        textStyle: theme.textTheme.titleMedium,
                      ),
                      onPressed: total == 0 ? null : () => _save(products),
                      icon: const Icon(Icons.add_task_rounded),
                      label: Text(total == 0
                          ? 'Xizmatni tanlang'
                          : '$total ta xizmatni qo\'shish'),
                    ),
                  ),
              ],
            );
          },
        ),
      ),
    );
  }
}

/// Bitta xizmat qatori: belgi, nomi va narxi, o'ngda [−] N [+].
class _ProductRow extends StatelessWidget {
  const _ProductRow({
    required this.product,
    required this.count,
    required this.single,
    required this.onTap,
    required this.onMinus,
    required this.onPlus,
  });

  final Product product;
  final int count;
  final bool single;
  final VoidCallback onTap;
  final VoidCallback onMinus;
  final VoidCallback onPlus;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final active = count > 0;
    final primary = theme.colorScheme.primary;
    return Material(
      color: active ? context.colorPrimarySoft : context.colorSurface,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(Radii.md),
        side: BorderSide(
          color: active ? primary : context.colorBorder,
          width: active ? 1.6 : 1,
        ),
      ),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(12, 10, 8, 10),
          child: Row(
            children: [
              Container(
                width: 42,
                height: 42,
                decoration: BoxDecoration(
                  color: active ? primary : context.colorSurfaceMuted,
                  borderRadius: BorderRadius.circular(Radii.sm),
                ),
                child: Icon(product.method.icon,
                    color: active ? Colors.white : primary),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      product.name,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: theme.textTheme.titleMedium,
                    ),
                    const SizedBox(height: 2),
                    Text(
                      product.priceLabel,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: theme.textTheme.bodyMedium?.copyWith(
                        color: context.colorTextSecondary,
                        fontFeatures: AppFonts.tabular,
                      ),
                    ),
                  ],
                ),
              ),
              if (single)
                Icon(Icons.chevron_right_rounded,
                    color: context.colorTextTertiary)
              else if (!active)
                IconButton.filledTonal(
                  tooltip: t('Qo\'shish'),
                  onPressed: onPlus,
                  icon: const Icon(Icons.add_rounded),
                )
              else
                Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    IconButton.outlined(
                      tooltip: t('Kamaytirish'),
                      onPressed: onMinus,
                      icon: Icon(
                          count == 1
                              ? Icons.delete_outline_rounded
                              : Icons.remove_rounded,
                          size: 20),
                    ),
                    SizedBox(
                      width: 34,
                      child: Text(
                        '$count',
                        textAlign: TextAlign.center,
                        style: theme.textTheme.titleLarge?.copyWith(
                          fontWeight: FontWeight.w800,
                          fontFeatures: AppFonts.tabular,
                        ),
                      ),
                    ),
                    IconButton.filled(
                      tooltip: t('Qo\'shish'),
                      onPressed: onPlus,
                      icon: const Icon(Icons.add_rounded, size: 20),
                    ),
                  ],
                ),
            ],
          ),
        ),
      ),
    );
  }
}
