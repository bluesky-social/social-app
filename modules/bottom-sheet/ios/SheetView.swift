import ExpoModulesCore
import React
import UIKit

class SheetView: ExpoView {
  // Views
  private var sheetVc: SheetViewController?
  private var innerView: UIView?
  private var touchHandler: RCTSurfaceTouchHandler?

  // Native content height observation (eliminates JS bridge round-trip)
  private var contentHeightObservation: NSKeyValueObservation?
  private weak var contentScrollComponentView: UIView?
  private weak var contentScrollView: UIScrollView?
  private var scrollViewBoundsObservation: NSKeyValueObservation?
  private var scrollContentSizeObservation: NSKeyValueObservation?
  private var lastMeasuredContentHeight: CGFloat?
  private var isContentMeasurementScheduled = false

  // Events
  private let onAttemptDismiss = EventDispatcher()
  private let onSnapPointChange = EventDispatcher()
  private let onStateChange = EventDispatcher()
  private let onPresentationSizeChange = EventDispatcher()
  private var didSeedCanvasSize = false

  // Open event firing
  private var isOpen: Bool = false {
    didSet {
      onStateChange([
        "state": isOpen ? "open" : "closed"
      ])
    }
  }

  // React view props
  var fullHeight = false
  var preventDismiss = false
  var preventExpansion = false
  var containerBackgroundColor: UIColor? {
    didSet {
      self.sheetVc?.setContainerBackgroundColor(containerBackgroundColor)
    }
  }
  var userInterfaceStyle: UIUserInterfaceStyle = .unspecified {
    didSet {
      self.sheetVc?.setUserInterfaceStyle(userInterfaceStyle)
    }
  }
  var popover: BottomSheetPopoverMode = .never
  var popoverWidth: CGFloat = 320
  var cornerRadius: CGFloat?
  var sourceViewTag: Int?
  var minHeight: CGFloat = 0
  var maxHeight: CGFloat?
  /*
   * React tag of the ScrollView that holds the content's scrollable part. Its
   * content size gives the content's natural height even when the content is
   * capped at the presented height, see `measureContentHeight()`.
   */
  var contentScrollViewTag: Int? {
    didSet {
      guard self.contentScrollViewTag != oldValue else { return }
      self.observeContentScrollView()
    }
  }
  private var lastPresentedSize = CGSize.zero
  private var lastPresentedInsets: UIEdgeInsets?
  private var lastPresentedBottomOffset: CGFloat?
  private var lastPresentedIsPopover: Bool?

  private var isOpening = false {
    didSet {
      if isOpening {
        onStateChange([
          "state": "opening"
        ])
      }
    }
  }
  private var isClosing = false {
    didSet {
      if isClosing {
        onStateChange([
          "state": "closing"
        ])
      }
    }
  }
  private var selectedDetentIdentifier: UISheetPresentationController.Detent.Identifier? {
    didSet {
      if selectedDetentIdentifier == .large {
        onSnapPointChange([
          "snapPoint": 2
        ])
      } else {
        onSnapPointChange([
          "snapPoint": 1
        ])
      }
    }
  }

  // MARK: - Lifecycle

  required init (appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    self.touchHandler = RCTSurfaceTouchHandler()
    SheetManager.shared.add(self)
  }

  /*
   * Fabric deletes this view without a JS close when its owner unmounts while
   * the sheet is up. Dismiss the sheet here, or UIKit keeps an empty sheet
   * presented. Don't send state events: the view is already gone from React.
   */
  deinit {
    if let sheetVc = self.sheetVc {
      Self.dismissOrphanedSheet(sheetVc)
    }
    self.teardown()
  }

  override func mountChildComponentView(
    _ childComponentView: UIView,
    index: Int
  ) {
    self.innerView = childComponentView
    touchHandler?.attach(to: childComponentView)
  }

  override func unmountChildComponentView(
    _ childComponentView: UIView,
    index: Int
  ) {
    touchHandler?.detach(from: childComponentView)

    childComponentView.removeFromSuperview()
    if self.innerView === childComponentView {
      self.innerView = nil
    }
  }

  // We'll grab the content height from here so we know the initial detent to set
  override func layoutSubviews() {
    super.layoutSubviews()
    self.seedCanvasSize()
    self.present()
  }

  private func seedCanvasSize() {
    guard !self.didSeedCanvasSize else { return }
    self.didSeedCanvasSize = true

    let bounds = self.window?.bounds ?? UIScreen.main.bounds
    let horizontalSizeClass =
      self.window?.traitCollection.horizontalSizeClass
        ?? self.traitCollection.horizontalSizeClass
    let canvasWidth: CGFloat
    if self.popover == .always ||
       (self.popover == .adaptive && horizontalSizeClass == .regular) {
      canvasWidth = min(self.popoverWidth, bounds.width)
    } else {
      canvasWidth = bounds.width
    }
    self.updateCanvasSize(width: canvasWidth)
  }

  /*
   * No dedupe here: `setViewSize` silently drops the update if the view has no
   * state yet, so remembering the last size would stop a retry from landing.
   * Expo already skips updates that don't change the stored size.
   */
  private func updateCanvasSize(width: CGFloat) {
    let bounds = self.window?.bounds ?? UIScreen.main.bounds
    let safeAreaInsets = self.window?.safeAreaInsets ?? .zero
    self.setViewSize(CGSize(
      width: width,
      height: max(0, bounds.height - safeAreaInsets.top)
    ))
  }

  /** Resets state after the sheet is dismissed, which notifies JS that it closed. */
  private func destroy() {
    let shouldNotifyClosed =
      self.sheetVc != nil || self.isOpen || self.isOpening || self.isClosing
    self.lastMeasuredContentHeight = nil
    if shouldNotifyClosed {
      self.isClosing = false
      self.isOpening = false
      self.isOpen = false
    }
    self.selectedDetentIdentifier = nil
    self.didSeedCanvasSize = false
    self.lastPresentedSize = .zero
    self.lastPresentedInsets = nil
    self.lastPresentedBottomOffset = nil
    self.lastPresentedIsPopover = nil
    self.teardown()
  }

  /** Releases native resources without sending any events. */
  private func teardown() {
    self.contentHeightObservation?.invalidate()
    self.contentHeightObservation = nil
    self.sheetVc = nil

    if let innerView = self.innerView {
      self.touchHandler?.detach(from: innerView)
    }
    self.touchHandler = nil
    self.innerView = nil
    SheetManager.shared.remove(self)
  }

  // MARK: - Presentation

  func present() {
    guard !self.isOpen,
          !self.isOpening,
          !self.isClosing,
          let innerView = self.innerView,
          let contentHeight = self.measureContentHeight(),
          contentHeight > 0 || self.fullHeight,
          let rvc = self.reactViewController() else {
      return
    }

    let sheetVc = SheetViewController(
      popoverMode: self.popover,
      popoverWidth: self.popoverWidth,
      preferredCornerRadius: self.cornerRadius,
      containerBackgroundColor: self.containerBackgroundColor,
      userInterfaceStyle: self.userInterfaceStyle
    )
    let clampedContentHeight = self.clampHeight(contentHeight)
    self.lastMeasuredContentHeight = contentHeight
    sheetVc.setDetents(
      contentHeight: clampedContentHeight,
      preventExpansion: self.preventExpansion,
      fullHeight: self.fullHeight
    )
    sheetVc.onPresentedBoundsChange = { [weak self] size, insets, bottomOffset, isPopover in
      self?.updatePresentedSize(
        size,
        insets: insets,
        bottomOffset: bottomOffset,
        isPopover: isPopover
      )
    }
    sheetVc.onAttemptDismiss = { [weak self] in
      self?.onAttemptDismiss()
    }
    sheetVc.onDetentChange = { [weak self] identifier in
      self?.selectedDetentIdentifier = identifier
    }
    sheetVc.onShouldDismiss = { [weak self] in
      guard let self = self else { return true }
      return !self.preventDismiss
    }
    sheetVc.onWillDismiss = { [weak self] in
      self?.isClosing = true
    }
    /*
     * Otherwise `isClosing` stays set after a cancelled swipe, and the sheet
     * ignores dismiss() and content size changes until it's closed (APP-3609).
     */
    sheetVc.onDismissCancelled = { [weak self] in
      guard let self = self, self.isClosing else { return }
      self.isClosing = false
      self.isOpen = true
    }
    sheetVc.onDidDismiss = { [weak self] in
      self?.destroy()
    }
    if let sheet = sheetVc.sheetPresentationController {
      sheet.delegate = sheetVc
      sheet.preferredCornerRadius = self.cornerRadius
      self.selectedDetentIdentifier = sheet.selectedDetentIdentifier
    }
    sheetVc.setContentView(innerView)

    if let popover = sheetVc.popoverPresentationController {
      let sourceView: UIView
      let sourceRect: CGRect

      if let tag = self.sourceViewTag,
         let anchoredView = self.appContext?.findView(withTag: tag, ofType: UIView.self) {
        sourceView = anchoredView
        sourceRect = anchoredView.bounds
      } else {
        sourceView = rvc.view
        sourceRect = CGRect(
          x: sourceView.bounds.midX,
          y: sourceView.bounds.midY,
          width: 1,
          height: 1
        )
      }

      sheetVc.setPopoverSource(sourceView: sourceView, sourceRect: sourceRect)
    }

    if #available(iOS 26.0, *),
       self.popover == .never,
       let tag = self.sourceViewTag,
       let sourceView = self.appContext?.findView(withTag: tag, ofType: UIView.self) {
      sheetVc.preferredTransition = .zoom { _ in
        return sourceView
      }
    }

    #if canImport(UIKit, _version: 9127.0.85)
    /*
     * A sheet only gets to opt out of the vertical bar (iPhone Duo, see
     * `SheetViewController.preferredVerticalBarBehavior`) when it controls the
     * status bar, which non-fullscreen presentations don't by default. Only
     * capture it when there is a vertical bar, so the status bar's style is
     * otherwise left to the screen behind the sheet, as before.
     */
    if #available(iOS 27.1, *), rvc.traitCollection.verticalBarEdge != .unspecified {
      sheetVc.modalPresentationCapturesStatusBarAppearance = true
    }
    #endif

    self.sheetVc = sheetVc
    self.isOpening = true
    if !self.fullHeight {
      self.startObservingContentHeight()
    }

    rvc.present(sheetVc, animated: true) { [weak self] in
      self?.isOpening = false
      self?.isOpen = true
    }
  }

  // Observe the content view's bounds via KVO so that height changes are detected
  // purely on the native side, without a JS bridge round-trip through onLayout.
  private func startObservingContentHeight() {
    self.contentHeightObservation?.invalidate()

    guard let contentView = self.innerView?.subviews.first else { return }

    self.contentHeightObservation = contentView.observe(
      \.bounds,
      options: [.new]
    ) { [weak self] _, _ in
      self?.scheduleContentMeasurement()
    }
  }

  private func observeContentScrollView() {
    self.scrollViewBoundsObservation?.invalidate()
    self.scrollContentSizeObservation?.invalidate()
    self.scrollViewBoundsObservation = nil
    self.scrollContentSizeObservation = nil
    self.contentScrollComponentView = nil
    self.contentScrollView = nil

    if let tag = self.contentScrollViewTag,
       let componentView = self.appContext?.findView(withTag: tag, ofType: UIView.self),
       let scrollView = (componentView as? UIScrollView)
         ?? componentView.subviews.lazy.compactMap({ $0 as? UIScrollView }).first {
      self.contentScrollComponentView = componentView
      self.contentScrollView = scrollView
      // The component view's bounds, unlike the scroll view's, don't move on scroll
      self.scrollViewBoundsObservation = componentView.observe(
        \.bounds,
        options: [.new]
      ) { [weak self] _, _ in
        self?.scheduleContentMeasurement()
      }
      self.scrollContentSizeObservation = scrollView.observe(
        \.contentSize,
        options: [.new]
      ) { [weak self] _, _ in
        self?.scheduleContentMeasurement()
      }
    }

    self.scheduleContentMeasurement()
  }

  /*
   * The content's natural height: its laid-out height, plus whatever part of
   * the ScrollView's content doesn't fit in the ScrollView. Capping the content
   * shrinks the first and grows the second by the same amount, so JS can cap the
   * content at the presented height and the ScrollView scrolls, without the cap
   * feeding back into the sheet's size (APP-3704).
   */
  private func measureContentHeight() -> CGFloat? {
    guard let contentView = self.innerView?.subviews.first else { return nil }
    var height = contentView.bounds.height
    // Until the content size lands, the content isn't capped yet, so its
    // laid-out height is already the natural height
    if let componentView = self.contentScrollComponentView,
       let scrollView = self.contentScrollView,
       componentView.isDescendant(of: contentView),
       scrollView.contentSize.height > 0 {
      height += scrollView.contentSize.height - componentView.bounds.height
    }
    return height
  }

  /*
   * Fabric mounts one layout change as several frame and content size updates,
   * and the measurement is only right once they've all landed.
   */
  private func scheduleContentMeasurement() {
    guard !self.isContentMeasurementScheduled else { return }
    self.isContentMeasurementScheduled = true
    DispatchQueue.main.async { [weak self] in
      guard let self = self else { return }
      self.isContentMeasurementScheduled = false
      self.updateContentHeight()
    }
  }

  // Calls updateContentSize directly rather than going through updateLayout(),
  // which has a prevLayoutDetentIdentifier guard that can block legitimate
  // content-driven updates when detent identifiers drift during animations.
  private func updateContentHeight() {
    guard self.isOpen || self.isOpening,
          !self.isClosing,
          !self.fullHeight,
          let height = self.measureContentHeight(),
          height > 0,
          self.lastMeasuredContentHeight.map({ abs($0 - height) >= 0.5 }) ?? true
    else { return }
    self.lastMeasuredContentHeight = height
    self.sheetVc?.updateContentSize(
      contentHeight: self.clampHeight(height),
      preventExpansion: self.preventExpansion
    )
    self.selectedDetentIdentifier = self.sheetVc?.getCurrentDetentIdentifier()
  }

  private func updatePresentedSize(
    _ size: CGSize,
    insets: UIEdgeInsets,
    bottomOffset: CGFloat,
    isPopover: Bool
  ) {
    guard size.width > 0, size.height > 0 else { return }
    let sizeChanged = size != self.lastPresentedSize
    let insetsChanged = self.lastPresentedInsets.map {
      abs($0.top - insets.top) > 0.5 ||
        abs($0.right - insets.right) > 0.5 ||
        abs($0.bottom - insets.bottom) > 0.5 ||
        abs($0.left - insets.left) > 0.5
    } ?? true
    let bottomOffsetChanged = self.lastPresentedBottomOffset.map {
      abs($0 - bottomOffset) > 1
    } ?? true
    let presentationKindChanged = self.lastPresentedIsPopover != isPopover
    guard sizeChanged || insetsChanged || bottomOffsetChanged || presentationKindChanged else {
      return
    }

    self.lastPresentedSize = size
    self.lastPresentedInsets = insets
    self.lastPresentedBottomOffset = bottomOffset
    self.lastPresentedIsPopover = isPopover
    // Keep the React canvas tall enough to measure auto-height content beyond
    // the current detent. Only its width follows the actual presentation frame.
    self.updateCanvasSize(width: size.width)
    self.onPresentationSizeChange([
      "width": size.width,
      "height": size.height,
      "isPopover": isPopover,
      "safeAreaInsets": [
        "top": insets.top,
        "right": insets.right,
        "bottom": insets.bottom,
        "left": insets.left
      ],
      "bottomOffset": bottomOffset
    ])
  }

  func dismiss() {
    guard !self.isClosing, let sheetVc = self.sheetVc else {
      return
    }

    self.isClosing = true
    DispatchQueue.main.async {
      sheetVc.dismiss(animated: true) { [weak self] in
        self?.destroy()
      }
    }
  }

  /**
   * Static so the closures never capture the deallocating view. Dismissing from
   * the presenting controller also removes anything presented on top of the
   * sheet.
   *
   * UIKit drops a dismiss while a transition is running, so wait for it to end
   * and check again. That covers the present animation, an interactive swipe
   * (one that completes dismisses the sheet itself, but one that springs back
   * would otherwise leave the empty sheet up), and a sheet stacked on this one
   * that's being dismissed. The hop to the next run loop lets UIKit finish the
   * transition before we look at it again.
   */
  private static func dismissOrphanedSheet(_ sheetVc: SheetViewController) {
    guard let presenting = sheetVc.presentingViewController else {
      return
    }

    if let coordinator = sheetVc.transitionCoordinator
      ?? sheetVc.presentedViewController?.transitionCoordinator {
      coordinator.animate(alongsideTransition: nil) { _ in
        DispatchQueue.main.async {
          Self.dismissOrphanedSheet(sheetVc)
        }
      }
      return
    }

    guard !sheetVc.isBeingDismissed else {
      return
    }
    presenting.dismiss(animated: true)
  }

  // MARK: - Utils

  private func clampHeight(_ height: CGFloat) -> CGFloat {
    let availableHeight = self.sheetVc?.availablePresentationHeight ?? {
      let bounds = self.window?.bounds ?? UIScreen.main.bounds
      let insets = self.window?.safeAreaInsets ?? .zero
      return max(1, bounds.height - insets.top - insets.bottom)
    }()
    let maxHeight = min(self.maxHeight ?? availableHeight, availableHeight)
    let minHeight = min(self.minHeight, maxHeight)
    return min(max(height, minHeight), maxHeight)
  }

}
