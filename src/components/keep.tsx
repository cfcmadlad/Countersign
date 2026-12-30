/** Text in which an order number such as PO-1042 is never split over two lines. */
export const Keep = ({ children }: { children: string }) => children.split(/(PO-\S+)/).map((part, index) => (index % 2 ? <span key={index} className="whitespace-nowrap">{part}</span> : part));
